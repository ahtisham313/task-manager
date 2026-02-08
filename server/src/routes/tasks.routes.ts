import { Router } from 'express';
import { authenticate } from '../middleware/auth.middleware.js';
import { createTask, updateTask, updateTaskStatus } from '../controllers/tasks.controller.js';

const router = Router();

// Test route to verify routing works
router.get('/test', (req, res) => {
    res.json({ message: 'Tasks routes are working!' });
});

router.post('/', authenticate, createTask);
router.patch('/:id', authenticate, updateTask);
router.patch('/:id/status', authenticate, updateTaskStatus);

export default router;

