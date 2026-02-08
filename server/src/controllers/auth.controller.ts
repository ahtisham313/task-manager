import type { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import pg from 'pg';
import dotenv from 'dotenv';

dotenv.config();

// Create PostgreSQL connection pool
const pool = new pg.Pool({
    connectionString: process.env.DATABASE_URL,
});

// Create Prisma adapter
const adapter = new PrismaPg(pool);

// Initialize Prisma Client with adapter
const prisma = new PrismaClient({ adapter });

interface RequestWithUser extends Request {
    user?: {
        userId: string;
        companyId: string;
        email: string;
    };
}

// Generate Token Helper
const generateToken = (userId: string, companyId: string, email: string) => {
    return jwt.sign(
        { userId, companyId, email },
        process.env.JWT_SECRET as string,
        { expiresIn: '24h' }
    );
};

export const register = async (req: Request, res: Response): Promise<void> => {
    try {
        const { email, password, name, companyName, companyId } = req.body;

        // Validation
        if (!email || !password || !name) {
            res.status(400).json({ message: 'Name, email and password are required' });
            return;
        }

        if (!companyName && !companyId) {
            res.status(400).json({ message: 'Company selection is required' });
            return;
        }

        // Check if user exists
        const existingUser = await prisma.user.findUnique({
            where: { email },
        });

        if (existingUser) {
            res.status(400).json({ message: 'User already exists' });
            return;
        }

        // Hash password
        const hashedPassword = await bcrypt.hash(password, 10);

        // Create/Join Company and Create User atomically
        const result = await prisma.$transaction(async (tx: any) => {
            let company;

            if (req.body.companyId) {
                // Join existing company
                company = await tx.company.findUnique({
                    where: { id: req.body.companyId },
                });

                if (!company) {
                    throw new Error('Company not found');
                }
            } else {
                // Check if company with same name already exists
                const existingCompany = await tx.company.findFirst({
                    where: {
                        name: {
                            equals: companyName,
                            mode: 'insensitive', // Case insensitive check
                        },
                    },
                });

                if (existingCompany) {
                    throw new Error('Company with this name already exists. Please join it instead.');
                }

                // Create new company
                company = await tx.company.create({
                    data: {
                        name: companyName,
                    },
                });
            }

            const user = await tx.user.create({
                data: {
                    email,
                    password: hashedPassword,
                    name,
                    companyId: company.id,
                },
            });

            return { company, user };
        });

        // Generate Token
        const token = generateToken(result.user.id, result.company.id, result.user.email);

        res.status(201).json({
            token,
            user: {
                id: result.user.id,
                name: result.user.name,
                email: result.user.email,
                companyId: result.company.id,
                companyName: result.company.name,
            },
        });
    } catch (error: any) {
        console.error('Registration error:', error);
        res.status(500).json({
            message: 'Server error during registration',
            error: error.message || error
        });
    }
};

export const login = async (req: Request, res: Response): Promise<void> => {
    try {
        const { email, password } = req.body;

        if (!email || !password) {
            res.status(400).json({ message: 'Email and password are required' });
            return;
        }

        const user = await prisma.user.findUnique({
            where: { email },
            include: { company: true },
        });

        if (!user) {
            res.status(400).json({ message: 'Invalid credentials' });
            return;
        }

        const isMatch = await bcrypt.compare(password, user.password);

        if (!isMatch) {
            res.status(400).json({ message: 'Invalid credentials' });
            return;
        }

        const token = generateToken(user.id, user.companyId, user.email);

        res.json({
            token,
            user: {
                id: user.id,
                name: user.name,
                email: user.email,
                companyId: user.company.id,
                companyName: user.company.name,
            },
        });
    } catch (error) {
        console.error('Login error:', error);
        res.status(500).json({ message: 'Server error during login' });
    }
};

export const getCurrentUser = async (req: RequestWithUser, res: Response): Promise<void> => {
    try {
        if (!req.user) {
            res.status(401).json({ message: 'Unauthorized' });
            return;
        }

        const user = await prisma.user.findUnique({
            where: { id: req.user.userId },
            include: { company: true },
        });

        if (!user) {
            res.status(404).json({ message: 'User not found' });
            return;
        }

        res.json({
            id: user.id,
            name: user.name,
            email: user.email,
            companyId: user.company.id,
            companyName: user.company.name,
        });
    } catch (error) {
        console.error('Get current user error:', error);
        res.status(500).json({ message: 'Server error fetching user' });
    }
};

export const getCompanies = async (req: Request, res: Response): Promise<void> => {
    try {
        const companies = await prisma.company.findMany({
            select: {
                id: true,
                name: true,
            },
            orderBy: {
                name: 'asc',
            },
        });
        res.json(companies);
    } catch (error: any) {
        console.error('[AUTH] Get companies error:', error);
        console.error('[AUTH] Error details:', error.message, error.stack);
        res.status(500).json({ message: 'Server error fetching companies', error: error.message });
    }
};
