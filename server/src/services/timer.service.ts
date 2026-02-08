import { PrismaClient, TaskStatus } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import pg from 'pg';
import dotenv from 'dotenv';

dotenv.config();

const pool = new pg.Pool({
    connectionString: process.env.DATABASE_URL,
});
const adapter = new PrismaPg(pool);
const prisma = new PrismaClient({ adapter });

interface TaskWithTimers {
    id: string;
    title: string;
    description: string | null;
    status: TaskStatus;
    projectId: string;
    accumulatedSeconds: number;
    activeTimers: Array<{
        id: string;
        userId: string;
        startedAt: Date;
        user: {
            id: string;
            name: string;
            email: string;
        };
    }>;
    currentTotalSeconds: number;
}

export const startTimer = async (userId: string, taskId: string, companyId: string): Promise<TaskWithTimers> => {
    // Use transaction to prevent race conditions
    return await prisma.$transaction(async (tx) => {
        // Check if ActiveTimer already exists for this user+task
        const existingTimer = await tx.activeTimer.findUnique({
            where: {
                taskId_userId: {
                    taskId,
                    userId,
                },
            },
        });

        if (existingTimer) {
            throw new Error('Timer already running');
        }

        // Get task and verify it exists
        const task = await tx.task.findUnique({
            where: { id: taskId },
            include: {
                project: true,
            },
        });

        if (!task) {
            throw new Error('Task not found');
        }

        // Verify task belongs to user's company
        if (task.project.companyId !== companyId) {
            throw new Error('Forbidden: You do not have access to this task');
        }

        // Create ActiveTimer record (unique constraint prevents duplicates)
        try {
            const newTimer = await tx.activeTimer.create({
                data: {
                    userId,
                    taskId,
                    startedAt: new Date(),
                },
            });
            console.log(`[TIMER SERVICE] Created ActiveTimer: id=${newTimer.id}, userId=${userId}, taskId=${taskId}, startedAt=${newTimer.startedAt}`);
        } catch (error: any) {
            // Handle unique constraint violation gracefully
            if (error.code === 'P2002') {
                console.log(`[TIMER SERVICE] Timer already exists for user ${userId} and task ${taskId}`);
                throw new Error('Timer already running');
            }
            console.error(`[TIMER SERVICE] Error creating timer:`, error);
            throw error;
        }

        // Update task status based on rules:
        // - TODO → IN_PROGRESS
        // - DONE → IN_PROGRESS (allow resuming work)
        // - IN_PROGRESS → stays IN_PROGRESS
        if (task.status === TaskStatus.TODO || task.status === TaskStatus.DONE) {
            await tx.task.update({
                where: { id: taskId },
                data: { status: TaskStatus.IN_PROGRESS },
            });
            console.log(`[TIMER SERVICE] Updated task ${taskId} status to IN_PROGRESS`);
        }

        // Get updated task WITHIN transaction to ensure we see the newly created timer
        const updatedTask = await tx.task.findUnique({
            where: { id: taskId },
            include: {
                project: true,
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

        if (!updatedTask) {
            throw new Error('Task not found after update');
        }

        // Verify task belongs to company (security)
        if (updatedTask.project.companyId !== companyId) {
            throw new Error('Forbidden: You do not have access to this task');
        }

        // Calculate currentTotalSeconds = accumulatedSeconds + sum of all active elapsed times
        const now = new Date();
        let activeElapsedSum = 0;

        console.log(`[TIMER SERVICE] getTaskWithTimers (in transaction) - taskId=${taskId}, found ${updatedTask.activeTimers.length} active timer(s)`);
        
        for (const timer of updatedTask.activeTimers) {
            const elapsed = Math.max(0, Math.floor((now.getTime() - timer.startedAt.getTime()) / 1000));
            activeElapsedSum += elapsed;
            console.log(`[TIMER SERVICE] Timer ${timer.id}: elapsed=${elapsed}s, startedAt=${timer.startedAt}`);
        }

        const currentTotalSeconds = Math.max(0, updatedTask.accumulatedSeconds + activeElapsedSum);
        console.log(`[TIMER SERVICE] Calculated time - accumulatedSeconds=${updatedTask.accumulatedSeconds}, activeElapsedSum=${activeElapsedSum}, currentTotalSeconds=${currentTotalSeconds}`);

        const result: TaskWithTimers = {
            id: updatedTask.id,
            title: updatedTask.title,
            description: updatedTask.description,
            status: updatedTask.status,
            projectId: updatedTask.projectId,
            accumulatedSeconds: updatedTask.accumulatedSeconds,
            activeTimers: updatedTask.activeTimers.map(timer => ({
                id: timer.id,
                userId: timer.userId,
                startedAt: timer.startedAt,
                user: timer.user,
            })),
            currentTotalSeconds,
        };

        console.log(`[TIMER SERVICE] Timer started successfully - taskId=${taskId}, activeTimers=${result.activeTimers.length}, currentTotalSeconds=${result.currentTotalSeconds}`);
        return result;
    });
};

export const stopTimer = async (userId: string, taskId: string, companyId: string): Promise<TaskWithTimers> => {
    // Use transaction to prevent race conditions
    return await prisma.$transaction(async (tx) => {
        // Find ActiveTimer for this user+task
        const activeTimer = await tx.activeTimer.findUnique({
            where: {
                taskId_userId: {
                    taskId,
                    userId,
                },
            },
        });

        if (!activeTimer) {
            throw new Error('Timer not running');
        }

        // Calculate elapsed time in seconds
        const now = new Date();
        const startedAt = activeTimer.startedAt;
        const elapsedSeconds = Math.max(0, Math.floor((now.getTime() - startedAt.getTime()) / 1000));

        // Get current task to update accumulatedSeconds
        const task = await tx.task.findUnique({
            where: { id: taskId },
            include: {
                project: true,
            },
        });

        if (!task) {
            throw new Error('Task not found');
        }

        // Verify task belongs to user's company
        if (task.project.companyId !== companyId) {
            throw new Error('Forbidden: You do not have access to this task');
        }

        // Add elapsed to task.accumulatedSeconds
        await tx.task.update({
            where: { id: taskId },
            data: {
                accumulatedSeconds: task.accumulatedSeconds + elapsedSeconds,
            },
        });

        // Delete ActiveTimer record
        await tx.activeTimer.delete({
            where: {
                taskId_userId: {
                    taskId,
                    userId,
                },
            },
        });

        // Note: We don't auto-move to DONE when stopping timer
        // Task status stays IN_PROGRESS unless manually moved to DONE

        // Return updated task with active timers
        return await getTaskWithTimers(taskId, companyId);
    });
};

export const getTaskWithTimers = async (taskId: string, companyId: string): Promise<TaskWithTimers> => {
    // Get task by ID
    const task = await prisma.task.findUnique({
        where: { id: taskId },
        include: {
            project: true,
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

    if (!task) {
        throw new Error('Task not found');
    }

    // Verify task belongs to company (security)
    if (task.project.companyId !== companyId) {
        throw new Error('Forbidden: You do not have access to this task');
    }

    // Calculate currentTotalSeconds = accumulatedSeconds + sum of all active elapsed times
    const now = new Date();
    let activeElapsedSum = 0;

    console.log(`[TIMER SERVICE] getTaskWithTimers - taskId=${taskId}, found ${task.activeTimers.length} active timer(s)`);
    
    for (const timer of task.activeTimers) {
        const elapsed = Math.max(0, Math.floor((now.getTime() - timer.startedAt.getTime()) / 1000));
        activeElapsedSum += elapsed;
        console.log(`[TIMER SERVICE] Timer ${timer.id}: elapsed=${elapsed}s, startedAt=${timer.startedAt}`);
    }

    const currentTotalSeconds = Math.max(0, task.accumulatedSeconds + activeElapsedSum);
    console.log(`[TIMER SERVICE] Calculated time - accumulatedSeconds=${task.accumulatedSeconds}, activeElapsedSum=${activeElapsedSum}, currentTotalSeconds=${currentTotalSeconds}`);

    return {
        id: task.id,
        title: task.title,
        description: task.description,
        status: task.status,
        projectId: task.projectId,
        accumulatedSeconds: task.accumulatedSeconds,
        activeTimers: task.activeTimers.map(timer => ({
            id: timer.id,
            userId: timer.userId,
            startedAt: timer.startedAt,
            user: timer.user,
        })),
        currentTotalSeconds,
    };
};

// Stop all active timers for a task (used when task status changes from IN_PROGRESS)
// Returns the stopped timer user IDs for socket event emission
export const stopAllTimersForTask = async (taskId: string, companyId: string): Promise<{ task: TaskWithTimers; stoppedUserIds: string[] }> => {
    return await prisma.$transaction(async (tx) => {
        // Get task with active timers
        const task = await tx.task.findUnique({
            where: { id: taskId },
            include: {
                project: true,
                activeTimers: true,
            },
        });

        if (!task) {
            throw new Error('Task not found');
        }

        // Verify task belongs to company
        if (task.project.companyId !== companyId) {
            throw new Error('Forbidden: You do not have access to this task');
        }

        // If no active timers, just return current state
        if (task.activeTimers.length === 0) {
            console.log(`[TIMER SERVICE] No active timers to stop for task ${taskId}`);
            const taskWithTimers = await getTaskWithTimers(taskId, companyId);
            return { task: taskWithTimers, stoppedUserIds: [] };
        }

        console.log(`[TIMER SERVICE] Stopping ${task.activeTimers.length} active timer(s) for task ${taskId}`);

        // Store user IDs before deletion for socket events
        const stoppedUserIds = task.activeTimers.map(t => t.userId);

        // Calculate total elapsed time from all active timers
        const now = new Date();
        let totalElapsedSeconds = 0;

        for (const timer of task.activeTimers) {
            const elapsed = Math.max(0, Math.floor((now.getTime() - timer.startedAt.getTime()) / 1000));
            totalElapsedSeconds += elapsed;
            console.log(`[TIMER SERVICE] Stopping timer ${timer.id} (userId=${timer.userId}): elapsed=${elapsed}s`);
        }

        // Add total elapsed to task.accumulatedSeconds
        await tx.task.update({
            where: { id: taskId },
            data: {
                accumulatedSeconds: task.accumulatedSeconds + totalElapsedSeconds,
            },
        });

        // Delete all ActiveTimer records for this task
        await tx.activeTimer.deleteMany({
            where: { taskId },
        });

        console.log(`[TIMER SERVICE] Stopped all timers for task ${taskId}, added ${totalElapsedSeconds}s to accumulated time`);

        // Return updated task with active timers (should be empty now) and stopped user IDs
        const taskWithTimers = await getTaskWithTimers(taskId, companyId);
        return { task: taskWithTimers, stoppedUserIds };
    });
};

export const cleanupUserTimers = async (userId: string): Promise<number> => {
    // Find all ActiveTimers for userId
    const activeTimers = await prisma.activeTimer.findMany({
        where: { userId },
        include: {
            task: true,
        },
    });

    let count = 0;
    const now = new Date();

    // For each timer: calculate elapsed, add to task, delete record
    for (const timer of activeTimers) {
        try {
            const elapsedSeconds = Math.max(0, Math.floor((now.getTime() - timer.startedAt.getTime()) / 1000));

            // Add elapsed to task.accumulatedSeconds
            await prisma.task.update({
                where: { id: timer.taskId },
                data: {
                    accumulatedSeconds: timer.task.accumulatedSeconds + elapsedSeconds,
                },
            });

            // Delete ActiveTimer record
            await prisma.activeTimer.delete({
                where: {
                    taskId_userId: {
                        taskId: timer.taskId,
                        userId: timer.userId,
                    },
                },
            });

            count++;
        } catch (error) {
            console.error(`Error cleaning up timer ${timer.id}:`, error);
            // Continue with other timers even if one fails
        }
    }

    return count;
};

// Cleanup stale timers (older than 24 hours)
export const cleanupStaleTimers = async (): Promise<number> => {
    const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);

    // Find all ActiveTimers older than 24 hours
    const staleTimers = await prisma.activeTimer.findMany({
        where: {
            startedAt: {
                lt: twentyFourHoursAgo,
            },
        },
        include: {
            task: true,
        },
    });

    let count = 0;
    const now = new Date();

    // For each stale timer: calculate elapsed, add to task, delete record
    for (const timer of staleTimers) {
        try {
            const elapsedSeconds = Math.max(0, Math.floor((now.getTime() - timer.startedAt.getTime()) / 1000));

            // Add elapsed to task.accumulatedSeconds
            await prisma.task.update({
                where: { id: timer.taskId },
                data: {
                    accumulatedSeconds: timer.task.accumulatedSeconds + elapsedSeconds,
                },
            });

            // Delete ActiveTimer record
            await prisma.activeTimer.delete({
                where: {
                    taskId_userId: {
                        taskId: timer.taskId,
                        userId: timer.userId,
                    },
                },
            });

            count++;
            console.log(`Cleaned up stale timer ${timer.id} for task ${timer.taskId}`);
        } catch (error) {
            console.error(`Error cleaning up stale timer ${timer.id}:`, error);
            // Continue with other timers even if one fails
        }
    }

    return count;
};

