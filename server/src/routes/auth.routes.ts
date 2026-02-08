import { Router } from 'express';
import { register, login, getCurrentUser, getCompanies } from '../controllers/auth.controller.js';
import { authenticate } from '../middleware/auth.middleware.js';

const router = Router();

router.post('/register', register);
router.post('/login', login);
router.get('/me', authenticate, getCurrentUser);
router.get('/companies', getCompanies);

export default router;
