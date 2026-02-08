import type { Response } from 'express';
import { PrismaClient } from '@prisma/client';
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

export const createProject = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        if (!req.user) {
            res.status(401).json({ message: 'Unauthorized' });
            return;
        }

        const { name } = req.body;
        const { companyId, userId } = req.user;

        if (!name) {
            res.status(400).json({ message: 'Project name is required' });
            return;
        }

        const project = await prisma.project.create({
            data: {
                name,
                companyId,
                createdBy: userId,
            },
            include: {
                creator: {
                    select: {
                        id: true,
                        name: true,
                        email: true,
                    },
                },
            },
        });

        res.status(201).json(project);
    } catch (error) {
        console.error('Create project error:', error);
        res.status(500).json({ message: 'Server error creating project' });
    }
};

export const getCompanyProjects = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        if (!req.user) {
            res.status(401).json({ message: 'Unauthorized' });
            return;
        }

        const { companyId } = req.user;

        const projects = await prisma.project.findMany({
            where: {
                companyId,
            },
            include: {
                creator: {
                    select: {
                        id: true,
                        name: true,
                        email: true,
                    },
                },
            },
            orderBy: {
                createdAt: 'desc',
            },
        });

        res.json(projects);
    } catch (error) {
        console.error('Get company projects error:', error);
        res.status(500).json({ message: 'Server error fetching projects' });
    }
};

export const getProjectById = async (req: AuthRequest, res: Response): Promise<void> => {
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

        const project = await prisma.project.findUnique({
            where: { id: projectId },
            include: {
                creator: {
                    select: {
                        id: true,
                        name: true,
                        email: true,
                    },
                },
                tasks: {
                    orderBy: {
                        createdAt: 'desc',
                    },
                },
            },
        });

        if (!project) {
            res.status(404).json({ message: 'Project not found' });
            return;
        }

        // Security check: verify project belongs to user's company
        if (project.companyId !== companyId) {
            res.status(403).json({ message: 'Forbidden: You do not have access to this project' });
            return;
        }

        res.json(project);
    } catch (error) {
        console.error('Get project by ID error:', error);
        res.status(500).json({ message: 'Server error fetching project' });
    }
};
