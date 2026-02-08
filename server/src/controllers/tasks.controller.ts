import type { Response } from 'express';
import { PrismaClient, TaskStatus } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import pg from 'pg';
import dotenv from 'dotenv';
import type { AuthRequest } from '../middleware/auth.middleware.js';

dotenv.config();

const pool = new pg.Pool({
    connectionString: process.env.DATABASE_URL,
});
const adapter = new PrismaPg(pool);
const prisma = new PrismaClient({ adapter });

export const createTask = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        if (!req.user) {
            res.status(401).json({ message: 'Unauthorized' });
            return;
        }

        const { title, description, projectId, assigneeIds } = req.body;
        const { companyId } = req.user;

        // Validate title
        if (!title || typeof title !== 'string' || title.trim().length === 0) {
            res.status(400).json({ message: 'Task title is required' });
            return;
        }

        // Validate projectId
        if (!projectId || typeof projectId !== 'string') {
            res.status(400).json({ message: 'Project ID is required' });
            return;
        }

        // Check project belongs to user's company
        const project = await prisma.project.findUnique({
            where: { id: projectId },
        });

        if (!project) {
            res.status(404).json({ message: 'Project not found' });
            return;
        }

        if (project.companyId !== companyId) {
            res.status(403).json({ message: 'Forbidden: You do not have access to this project' });
            return;
        }

        // Validate assigneeIds if provided
        if (assigneeIds !== undefined && assigneeIds !== null) {
            if (!Array.isArray(assigneeIds)) {
                res.status(400).json({ message: 'Assignee IDs must be an array' });
                return;
            }

            // Verify all assignee users belong to the same company
            if (assigneeIds.length > 0) {
                const assigneeUsers = await prisma.user.findMany({
                    where: {
                        id: { in: assigneeIds },
                        companyId: companyId,
                    },
                });

                if (assigneeUsers.length !== assigneeIds.length) {
                    res.status(400).json({ message: 'One or more assignees do not belong to your company' });
                    return;
                }
            }
        }

        // Create task
        const taskData: any = {
            title: title.trim(),
            description: description?.trim() || null,
            status: TaskStatus.TODO,
            projectId,
        };

        // Add assignments if provided
        if (assigneeIds && Array.isArray(assigneeIds) && assigneeIds.length > 0) {
            taskData.assignments = {
                create: assigneeIds.map((userId: string) => ({
                    userId: userId,
                })),
            };
        }

        const task = await prisma.task.create({
            data: taskData,
            include: {
                assignments: {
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

        res.status(201).json(task);
    } catch (error: any) {
        console.error('Create task error:', error);
        console.error('Error details:', {
            message: error.message,
            code: error.code,
            meta: error.meta,
        });
        
        // Return more specific error messages
        if (error.code === 'P2002') {
            res.status(400).json({ message: 'Task assignment already exists' });
            return;
        }
        
        if (error.code === 'P2003') {
            res.status(400).json({ message: 'Invalid user or project reference' });
            return;
        }

        res.status(500).json({ 
            message: 'Server error creating task',
            error: process.env.NODE_ENV === 'development' ? error.message : undefined
        });
    }
};

export const getProjectTasks = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        if (!req.user) {
            res.status(401).json({ message: 'Unauthorized' });
            return;
        }

        const { id } = req.params;
        const { companyId } = req.user;

        // Ensure id is a string (handle array case from express)
        const projectId = Array.isArray(id) ? id[0] : id;

        if (!projectId) {
            res.status(400).json({ message: 'Project ID is required' });
            return;
        }

        // Check project belongs to user's company
        const project = await prisma.project.findUnique({
            where: { id: projectId },
        });

        if (!project) {
            res.status(404).json({ message: 'Project not found' });
            return;
        }

        if (project.companyId !== companyId) {
            res.status(403).json({ message: 'Forbidden: You do not have access to this project' });
            return;
        }

        // Get all tasks for project
        const tasks = await prisma.task.findMany({
            where: {
                projectId,
            },
            include: {
                assignments: {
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
            orderBy: {
                createdAt: 'desc',
            },
        });

        res.json(tasks);
    } catch (error) {
        console.error('Get project tasks error:', error);
        res.status(500).json({ message: 'Server error fetching tasks' });
    }
};

export const updateTask = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        if (!req.user) {
            res.status(401).json({ message: 'Unauthorized' });
            return;
        }

        const { id } = req.params;
        const { title, description, assigneeIds } = req.body;
        const { companyId } = req.user;

        // Ensure id is a string
        const taskId = Array.isArray(id) ? id[0] : id;

        if (!taskId) {
            res.status(400).json({ message: 'Task ID is required' });
            return;
        }

        // Get task with project
        const task = await prisma.task.findUnique({
            where: { id: taskId },
            include: {
                project: true,
            },
        });

        if (!task) {
            res.status(404).json({ message: 'Task not found' });
            return;
        }

        // Check task's project belongs to user's company
        if (task.project.companyId !== companyId) {
            res.status(403).json({ message: 'Forbidden: You do not have access to this task' });
            return;
        }

        // Update task
        const updatedTask = await prisma.task.update({
            where: { id: taskId },
            data: {
                ...(title !== undefined && { title: title.trim() }),
                ...(description !== undefined && { description: description?.trim() || null }),
            },
            include: {
                assignments: {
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

        // Handle assignees: delete old, create new
        if (assigneeIds !== undefined) {
            // Delete existing assignments
            await prisma.taskAssignment.deleteMany({
                where: { taskId },
            });

            // Create new assignments if provided
            if (Array.isArray(assigneeIds) && assigneeIds.length > 0) {
                await prisma.taskAssignment.createMany({
                    data: assigneeIds.map((userId: string) => ({
                        taskId,
                        userId,
                    })),
                });
            }

            // Fetch updated task with new assignments
            const taskWithAssignments = await prisma.task.findUnique({
                where: { id: taskId },
                include: {
                    assignments: {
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

            res.json(taskWithAssignments);
        } else {
            res.json(updatedTask);
        }
    } catch (error) {
        console.error('Update task error:', error);
        res.status(500).json({ message: 'Server error updating task' });
    }
};

export const updateTaskStatus = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        if (!req.user) {
            res.status(401).json({ message: 'Unauthorized' });
            return;
        }

        const { id } = req.params;
        const { status } = req.body;
        const { companyId } = req.user;

        // Ensure id is a string
        const taskId = Array.isArray(id) ? id[0] : id;

        if (!taskId) {
            res.status(400).json({ message: 'Task ID is required' });
            return;
        }

        // Validate status
        if (!status || !Object.values(TaskStatus).includes(status)) {
            res.status(400).json({ message: 'Valid status is required (TODO, IN_PROGRESS, or DONE)' });
            return;
        }

        // Get task with project
        const task = await prisma.task.findUnique({
            where: { id: taskId },
            include: {
                project: true,
            },
        });

        if (!task) {
            res.status(404).json({ message: 'Task not found' });
            return;
        }

        // Check task's project belongs to user's company
        if (task.project.companyId !== companyId) {
            res.status(403).json({ message: 'Forbidden: You do not have access to this task' });
            return;
        }

        // If task is being moved FROM IN_PROGRESS to any other status, stop all active timers
        const wasInProgress = task.status === TaskStatus.IN_PROGRESS;
        const newStatus = status as TaskStatus;
        const isMovingAwayFromInProgress = wasInProgress && newStatus !== TaskStatus.IN_PROGRESS;

        let stoppedUserIds: string[] = [];
        let timerResult: any = null;

        if (isMovingAwayFromInProgress) {
            console.log(`[TASK STATUS] Task ${taskId} moving from IN_PROGRESS to ${newStatus}, stopping all active timers...`);
            try {
                const timerService = await import('../services/timer.service.js');
                const result = await timerService.stopAllTimersForTask(taskId, companyId);
                timerResult = result.task;
                stoppedUserIds = result.stoppedUserIds;
                console.log(`[TASK STATUS] All timers stopped for task ${taskId}, stopped ${stoppedUserIds.length} user(s)`);
            } catch (error: any) {
                console.error(`[TASK STATUS] Error stopping timers for task ${taskId}:`, error);
                // Continue with status update even if timer stop fails
            }
        }

        // Update task status
        const updatedTask = await prisma.task.update({
            where: { id: taskId },
            data: {
                status: status as TaskStatus,
            },
            include: {
                assignments: {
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

        // Emit socket events if timers were stopped
        if (isMovingAwayFromInProgress && timerResult) {
            try {
                const timerController = await import('./timer.controller.js');
                const { getIoInstance } = timerController as any;
                const ioInstance = getIoInstance ? getIoInstance() : null;
                
                if (ioInstance && task.projectId) {
                    const roomName = `project:${task.projectId}`;
                    
                    // Emit a single timer:stopped event for the task (all timers stopped)
                    // This is more efficient than emitting per user
                    ioInstance.to(roomName).emit('timer:stopped', {
                        taskId: updatedTask.id,
                        userId: null, // null indicates all timers were stopped
                        activeTimers: [], // All timers stopped
                        currentTotalSeconds: timerResult.currentTotalSeconds,
                        accumulatedSeconds: timerResult.accumulatedSeconds,
                    });
                    
                    // Also emit timer:stopped for each specific user so their UI updates correctly
                    for (const userId of stoppedUserIds) {
                        ioInstance.to(roomName).emit('timer:stopped', {
                            taskId: updatedTask.id,
                            userId: userId,
                            activeTimers: [], // All timers stopped
                            currentTotalSeconds: timerResult.currentTotalSeconds,
                            accumulatedSeconds: timerResult.accumulatedSeconds,
                        });
                    }
                    
                    console.log(`[TASK STATUS] ✅ Emitted timer:stopped events for task ${updatedTask.id}, stopped ${stoppedUserIds.length} user(s) in room ${roomName}`);
                } else {
                    console.warn(`[TASK STATUS] ⚠️ Cannot emit timer:stopped - ioInstance: ${!!ioInstance}, projectId: ${task.projectId}`);
                }
            } catch (error) {
                console.error('[TASK STATUS] ❌ Error emitting timer stopped event:', error);
            }
        } else {
            if (isMovingAwayFromInProgress) {
                console.warn(`[TASK STATUS] ⚠️ Timers should have been stopped but timerResult is missing. timerResult: ${!!timerResult}, stoppedUserIds: ${stoppedUserIds.length}`);
            }
        }

        res.json(updatedTask);
    } catch (error) {
        console.error('Update task status error:', error);
        res.status(500).json({ message: 'Server error updating task status' });
    }
};

