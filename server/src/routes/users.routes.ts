import { Router } from 'express';
import { authenticate } from '../middleware/auth.middleware.js';
import { getCompanyUsers } from '../controllers/users.controller.js';

const router = Router();

router.get('/company', authenticate, getCompanyUsers);

export default router;
