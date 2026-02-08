import type { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';

interface JwtPayload {
    userId: string;
    companyId: string;
    email: string;
}

export interface AuthRequest extends Request {
    user?: JwtPayload;
}

export const authenticate = (req: AuthRequest, res: Response, next: NextFunction): void => {
    try {
        const authHeader = req.headers.authorization;

        if (!authHeader || !authHeader.startsWith('Bearer ')) {
            res.status(401).json({ message: 'Authentication token required' });
            return;
        }

        const token = authHeader.split(' ')[1];

        if (!token) {
            res.status(401).json({ message: 'Authentication token required' });
            return;
        }

        if (!process.env.JWT_SECRET) {
            throw new Error('JWT_SECRET is not defined');
        }

        // Verify returns string | JwtPayload, so we cast to JwtPayload
        const decoded = jwt.verify(token, process.env.JWT_SECRET as string) as unknown as JwtPayload;

        // Ensure decoded has the required properties
        if (typeof decoded === 'object' && 'userId' in decoded) {
            req.user = decoded as JwtPayload;
            next();
        } else {
            res.status(401).json({ message: 'Invalid token structure' });
        }

    } catch (error) {
        res.status(401).json({ message: 'Invalid or expired token' });
    }
};

