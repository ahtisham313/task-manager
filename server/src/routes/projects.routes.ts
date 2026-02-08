import { Router } from 'express';
import { authenticate } from '../middleware/auth.middleware.js';
import { createProject, getCompanyProjects, getProjectById } from '../controllers/projects.controller.js';
import { getProjectTasks } from '../controllers/tasks.controller.js';

const router = Router();

router.post('/', authenticate, createProject);
router.get('/', authenticate, getCompanyProjects);
router.get('/:id/tasks', authenticate, getProjectTasks);
router.get('/:id', authenticate, getProjectById);

export default router;
