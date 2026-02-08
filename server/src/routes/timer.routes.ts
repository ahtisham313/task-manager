import { Router } from 'express';
import { authenticate } from '../middleware/auth.middleware.js';
import { startTimer, stopTimer, getTaskTimer } from '../controllers/timer.controller.js';

const router = Router();

// Add logging middleware for timer routes
router.use((req, res, next) => {
    // Only log timer-related routes
    if (req.path.includes('/timer')) {
        console.log(`[TIMER ROUTE] ${req.method} ${req.path}`);
        console.log(`[TIMER ROUTE] Params:`, req.params);
        console.log(`[TIMER ROUTE] Query:`, req.query);
        console.log(`[TIMER ROUTE] Body:`, req.body);
        console.log(`[TIMER ROUTE] Headers:`, req.headers.authorization ? 'Authorization present' : 'No authorization');
    }
    next();
});

router.post('/tasks/:id/timer/start', authenticate, startTimer);
router.post('/tasks/:id/timer/stop', authenticate, stopTimer);
router.get('/tasks/:id/timer', authenticate, getTaskTimer);

export default router;

