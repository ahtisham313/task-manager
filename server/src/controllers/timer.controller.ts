import type { Response } from 'express';
import type { Server } from 'socket.io';
import type { AuthRequest } from '../middleware/auth.middleware.js';
import * as timerService from '../services/timer.service.js';

// Store io instance (will be set from index.ts)
let ioInstance: Server | null = null;

export const setIoInstance = (io: Server): void => {
    ioInstance = io;
};

export const getIoInstance = (): Server | null => {
    return ioInstance;
};

export const startTimer = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        console.log('=== START TIMER REQUEST ===');
        console.log('Params:', req.params);
        console.log('User:', req.user);

        if (!req.user) {
            console.log('ERROR: No user in request');
            res.status(401).json({ message: 'Unauthorized' });
            return;
        }

        const { id } = req.params;
        const { userId, companyId } = req.user;

        // Ensure id is a string
        const taskId = Array.isArray(id) ? id[0] : id;

        if (!taskId) {
            console.log('ERROR: No task ID');
            res.status(400).json({ message: 'Task ID is required' });
            return;
        }

        console.log(`Starting timer for task ${taskId}, user ${userId}, company ${companyId}`);

        // Start timer (validates company access internally)
        const updatedTask = await timerService.startTimer(userId, taskId, companyId);

        console.log('Timer started successfully:', {
            taskId: updatedTask.id,
            activeTimers: updatedTask.activeTimers.length,
            currentTotalSeconds: updatedTask.currentTotalSeconds
        });

        // Get user info for socket event (using shared prisma from timer service)
        const { PrismaClient } = await import('@prisma/client');
        const { PrismaPg } = await import('@prisma/adapter-pg');
        const pg = await import('pg');
        const dotenv = await import('dotenv');
        dotenv.config();

        const pool = new pg.Pool({
            connectionString: process.env.DATABASE_URL,
        });
        const adapter = new PrismaPg(pool);
        const prisma = new PrismaClient({ adapter });

        let userName = 'Unknown';
        try {
            const user = await prisma.user.findUnique({
                where: { id: userId },
                select: { name: true },
            });
            if (user) {
                userName = user.name;
            }
        } catch (err) {
            console.error('Error fetching user name:', err);
        }

        // Emit socket event 'timer:started' with taskId, userId, userName
        if (ioInstance) {
            const roomName = `project:${updatedTask.projectId}`;

            // Start timer broadcast for this project if not already running
            // This ensures the broadcast runs when a timer is started
            const { startTimerBroadcast } = await import('../sockets/handlers.js');
            startTimerBroadcast(updatedTask.projectId, ioInstance);

            ioInstance.to(roomName).emit('timer:started', {
                taskId: updatedTask.id,
                userId: userId,
                userName: userName,
                activeTimers: updatedTask.activeTimers,
                currentTotalSeconds: updatedTask.currentTotalSeconds,
                status: updatedTask.status, // Include status in case it changed
            });

            // Also emit task:updated if status changed
            if (updatedTask.status) {
                ioInstance.to(roomName).emit('task:updated', {
                    taskId: updatedTask.id,
                    newStatus: updatedTask.status,
                    projectId: updatedTask.projectId,
                });
            }
        }

        res.json({
            success: true,
            task: updatedTask,
        });
    } catch (error: any) {
        console.error('Start timer error:', error);
        if (error.message === 'Timer already running') {
            res.status(400).json({ message: error.message });
            return;
        }
        if (error.message === 'Task not found' || error.message.includes('Forbidden')) {
            res.status(404).json({ message: error.message });
            return;
        }
        res.status(500).json({ message: 'Server error starting timer' });
    }
};

export const stopTimer = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        if (!req.user) {
            res.status(401).json({ message: 'Unauthorized' });
            return;
        }

        const { id } = req.params;
        const { userId, companyId } = req.user;

        // Ensure id is a string
        const taskId = Array.isArray(id) ? id[0] : id;

        if (!taskId) {
            res.status(400).json({ message: 'Task ID is required' });
            return;
        }

        // Stop timer (validates company access internally)
        const updatedTask = await timerService.stopTimer(userId, taskId, companyId);

        // Emit socket event 'timer:stopped' with taskId, userId
        if (ioInstance) {
            const roomName = `project:${updatedTask.projectId}`;
            ioInstance.to(roomName).emit('timer:stopped', {
                taskId: updatedTask.id,
                userId: userId,
                activeTimers: updatedTask.activeTimers,
                accumulatedSeconds: updatedTask.accumulatedSeconds,
                currentTotalSeconds: updatedTask.currentTotalSeconds,
            });
        }

        res.json({
            success: true,
            task: updatedTask,
        });
    } catch (error: any) {
        console.error('Stop timer error:', error);
        if (error.message === 'Timer not running') {
            res.status(400).json({ message: error.message });
            return;
        }
        if (error.message === 'Task not found' || error.message.includes('Forbidden')) {
            res.status(404).json({ message: error.message });
            return;
        }
        res.status(500).json({ message: 'Server error stopping timer' });
    }
};

export const getTaskTimer = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        if (!req.user) {
            res.status(401).json({ message: 'Unauthorized' });
            return;
        }

        const { id } = req.params;
        const { companyId } = req.user;

        // Ensure id is a string
        const taskId = Array.isArray(id) ? id[0] : id;

        if (!taskId) {
            res.status(400).json({ message: 'Task ID is required' });
            return;
        }

        // Get task with timer state
        const task = await timerService.getTaskWithTimers(taskId, companyId);

        res.json(task);
    } catch (error: any) {
        console.error('Get task timer error:', error);
        if (error.message === 'Task not found' || error.message.includes('Forbidden')) {
            res.status(404).json({ message: error.message });
            return;
        }
        res.status(500).json({ message: 'Server error fetching task timer' });
    }
};

