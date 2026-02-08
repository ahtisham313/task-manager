import type { Socket } from 'socket.io';
import type { Server } from 'socket.io';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import pg from 'pg';
import dotenv from 'dotenv';
import * as timerService from '../services/timer.service.js';

dotenv.config();

const pool = new pg.Pool({
    connectionString: process.env.DATABASE_URL,
});
const adapter = new PrismaPg(pool);
const prisma = new PrismaClient({ adapter });

interface SocketUser {
    userId: string;
    companyId: string;
    email: string;
}

// Map to track timer broadcast intervals per project
const projectTimerIntervals = new Map<string, NodeJS.Timeout>();
// Map to track number of users in each project room
const projectUserCounts = new Map<string, number>();
// Map to track when broadcast was started (to prevent immediate stop)
const broadcastStartTimes = new Map<string, number>();

// Broadcast timer ticks for a specific project
const broadcastTimerTicks = async (projectId: string, io: Server): Promise<boolean> => {
    try {
        // Query all tasks with active timers for this project
        const tasks = await prisma.task.findMany({
            where: {
                projectId,
                activeTimers: {
                    some: {},
                },
            },
            include: {
                activeTimers: {
                    include: {
                        user: {
                            select: {
                                id: true,
                                name: true,
                                email: true,
                            },
                        },
                    },
                },
            },
        });

        const startTime = broadcastStartTimes.get(projectId);
        const timeSinceStart = startTime ? Date.now() - startTime : Infinity;
        const isRecentlyStarted = timeSinceStart < 3000; // 3 second grace period

        // If no tasks with active timers, return false to stop broadcast
        // BUT: don't stop if we just started (grace period to handle race conditions)
        if (tasks.length === 0) {
            if (isRecentlyStarted) {
                console.log(`[BROADCAST] No active timers found for project ${projectId}, but recently started (${Math.round(timeSinceStart)}ms ago), continuing...`);
                return true; // Keep running during grace period
            }
            console.log(`[BROADCAST] No active timers found for project ${projectId}, stopping broadcast`);
            return false;
        }

        const roomName = `project:${projectId}`;
        let hasAnyActiveTimers = false;

        // For each task, calculate currentTotalSeconds and emit
        for (const task of tasks) {
            if (task.activeTimers.length === 0) continue;

            hasAnyActiveTimers = true;

            const now = new Date();
            let activeElapsedSum = 0;

            for (const timer of task.activeTimers) {
                const elapsed = Math.max(0, Math.floor((now.getTime() - timer.startedAt.getTime()) / 1000));
                activeElapsedSum += elapsed;
            }

            const currentTotalSeconds = task.accumulatedSeconds + activeElapsedSum;

            // Emit 'timer:tick' to project room (one per task for simplicity)
            io.to(roomName).emit('timer:tick', {
                taskId: task.id,
                currentTotalSeconds,
                activeTimers: task.activeTimers.map(timer => ({
                    id: timer.id,
                    userId: timer.userId,
                    startedAt: timer.startedAt,
                    user: timer.user,
                })),
            });
        }

        if (hasAnyActiveTimers) {
            console.log(`[BROADCAST] Found ${tasks.length} task(s) with active timers for project ${projectId}`);
        }

        return hasAnyActiveTimers;
    } catch (error) {
        console.error(`Error broadcasting timer ticks for project ${projectId}:`, error);
        return false;
    }
};

// Start timer broadcast for a project if not already running
export const startTimerBroadcast = (projectId: string, io: Server): void => {
    if (projectTimerIntervals.has(projectId)) {
        // Already running - don't restart, but update start time for grace period
        console.log(`[BROADCAST] Timer broadcast already running for project ${projectId}, updating grace period`);
        broadcastStartTimes.set(projectId, Date.now());
        return;
    }

    // Record when we started the broadcast (for grace period)
    broadcastStartTimes.set(projectId, Date.now());

    // Start broadcasting every 1 second
    const interval = setInterval(async () => {
        const hasActiveTimers = await broadcastTimerTicks(projectId, io);
        
        // Stop broadcast if no active timers (grace period handled in broadcastTimerTicks)
        if (!hasActiveTimers) {
            stopTimerBroadcast(projectId);
        }
    }, 1000);

    projectTimerIntervals.set(projectId, interval);
    console.log(`[BROADCAST] Started timer broadcast for project: ${projectId}`);
};

// Stop timer broadcast for a project
const stopTimerBroadcast = (projectId: string): void => {
    const interval = projectTimerIntervals.get(projectId);
    if (interval) {
        clearInterval(interval);
        projectTimerIntervals.delete(projectId);
        broadcastStartTimes.delete(projectId);
        console.log(`[BROADCAST] Stopped timer broadcast for project: ${projectId}`);
    }
};

// Increment user count for a project room
const incrementProjectUserCount = (projectId: string): void => {
    const count = projectUserCounts.get(projectId) || 0;
    projectUserCounts.set(projectId, count + 1);
};

// Decrement user count for a project room
const decrementProjectUserCount = (projectId: string): number => {
    const count = projectUserCounts.get(projectId) || 0;
    const newCount = Math.max(0, count - 1);
    projectUserCounts.set(projectId, newCount);
    return newCount;
};

export const setupSocketHandlers = (socket: Socket, io: Server): void => {
    // Store user info in socket data
    const socketUser = socket.handshake.auth as SocketUser;

    console.log('Socket connected:', socket.id, 'User:', socketUser?.userId);

    // Join project room
    socket.on('join:project', async (data: { projectId: string }) => {
        try {
            const { projectId } = data;

            if (!projectId) {
                socket.emit('error', { message: 'Project ID is required' });
                return;
            }

            if (!socketUser?.companyId) {
                socket.emit('error', { message: 'Unauthorized' });
                return;
            }

            // Verify user has access to project
            const project = await prisma.project.findUnique({
                where: { id: projectId },
            });

            if (!project) {
                socket.emit('error', { message: 'Project not found' });
                return;
            }

            if (project.companyId !== socketUser.companyId) {
                socket.emit('error', { message: 'Forbidden: You do not have access to this project' });
                return;
            }

            // Join the project room
            const roomName = `project:${projectId}`;
            socket.join(roomName);
            console.log(`User ${socketUser.userId} joined room: ${roomName}`);

            // Increment user count and start timer broadcast if first user
            incrementProjectUserCount(projectId);
            startTimerBroadcast(projectId, io);

            socket.emit('joined:project', { projectId });
        } catch (error) {
            console.error('Error joining project room:', error);
            socket.emit('error', { message: 'Failed to join project room' });
        }
    });

    // Leave project room
    socket.on('leave:project', (data: { projectId: string }) => {
        const { projectId } = data;
        if (projectId) {
            const roomName = `project:${projectId}`;
            socket.leave(roomName);
            console.log(`User ${socketUser?.userId} left room: ${roomName}`);

            // Decrement user count
            const remainingUsers = decrementProjectUserCount(projectId);
            
            // Check ACTUAL room size (more reliable than our counter)
            const room = io.sockets.adapter.rooms.get(roomName);
            const actualRoomSize = room ? room.size : 0;
            
            console.log(`[LEAVE PROJECT] Project ${projectId}: Counter=${remainingUsers}, Actual room size=${actualRoomSize}`);
            
            // Only stop timer broadcast if NO users left in room (check actual room size)
            if (actualRoomSize === 0) {
                console.log(`[LEAVE PROJECT] Stopping timer broadcast for project ${projectId} - no users left`);
                stopTimerBroadcast(projectId);
            } else {
                console.log(`[LEAVE PROJECT] Keeping timer broadcast running - ${actualRoomSize} user(s) still in room`);
            }
        }
    });

    // Handle task moved event
    socket.on('task:moved', async (data: { taskId: string; newStatus: string; projectId: string }) => {
        try {
            const { taskId, newStatus, projectId } = data;

            if (!taskId || !newStatus || !projectId) {
                socket.emit('error', { message: 'Missing required fields' });
                return;
            }

            if (!socketUser?.companyId) {
                socket.emit('error', { message: 'Unauthorized' });
                return;
            }

            // Verify task belongs to user's company
            const task = await prisma.task.findUnique({
                where: { id: taskId },
                include: {
                    project: true,
                },
            });

            if (!task) {
                socket.emit('error', { message: 'Task not found' });
                return;
            }

            if (task.project.companyId !== socketUser.companyId) {
                socket.emit('error', { message: 'Forbidden: You do not have access to this task' });
                return;
            }

            // Broadcast to all other users in the project room (excluding sender)
            const roomName = `project:${projectId}`;
            socket.to(roomName).emit('task:updated', {
                taskId,
                newStatus,
                projectId,
            });

            console.log(`Task ${taskId} moved to ${newStatus} in project ${projectId}`);
        } catch (error) {
            console.error('Error handling task:moved:', error);
            socket.emit('error', { message: 'Failed to broadcast task update' });
        }
    });

    // Handle disconnect
    socket.on('disconnect', async () => {
        console.log('User disconnected:', socket.id);

        try {
            // Extract userId from socket session
            const userId = socketUser?.userId;

            if (userId) {
                // Get all tasks that had timers for this user BEFORE cleanup (to broadcast updates)
                const activeTimersBeforeCleanup = await prisma.activeTimer.findMany({
                    where: { userId },
                    include: {
                        task: {
                            include: {
                                project: true,
                            },
                        },
                    },
                });

                // Call timerService.cleanupUserTimers(userId)
                const count = await timerService.cleanupUserTimers(userId);

                if (count > 0) {
                    console.log(`Cleaned up ${count} timers for user ${userId}`);

                    // Broadcast 'timer:stopped' for each cleaned timer
                    for (const timer of activeTimersBeforeCleanup) {
                        const roomName = `project:${timer.task.projectId}`;
                        io.to(roomName).emit('timer:stopped', {
                            taskId: timer.taskId,
                            userId: userId,
                            activeTimers: [], // Will be updated by next tick
                            currentTotalSeconds: timer.task.accumulatedSeconds,
                        });
                    }
                }
            }

            // Leave all project rooms and update user counts
            const rooms = Array.from(socket.rooms);
            for (const room of rooms) {
                if (room.startsWith('project:')) {
                    const projectId = room.replace('project:', '');
                    const remainingUsers = decrementProjectUserCount(projectId);
                    if (remainingUsers === 0) {
                        stopTimerBroadcast(projectId);
                    }
                }
            }
        } catch (error) {
            console.error('Error during disconnect cleanup:', error);
        }
    });
};
