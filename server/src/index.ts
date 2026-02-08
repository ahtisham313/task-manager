import express from 'express';
import cors from 'cors';
import { createServer } from 'http';
import { Server } from 'socket.io';
import dotenv from 'dotenv';
import authRoutes from './routes/auth.routes.js';
import usersRoutes from './routes/users.routes.js';
import projectsRoutes from './routes/projects.routes.js';
import tasksRoutes from './routes/tasks.routes.js';
import timerRoutes from './routes/timer.routes.js';
import { setupSocketHandlers } from './sockets/handlers.js';
import { setIoInstance } from './controllers/timer.controller.js';
import { cleanupStaleTimers } from './services/timer.service.js';

dotenv.config();

const app = express();
const httpServer = createServer(app);
const io = new Server(httpServer, {
  cors: {
    origin: "http://localhost:5173", // Vite default port
    methods: ["GET", "POST"],
    credentials: true
  }
});

// Middleware
app.use(cors());
app.use(express.json());

// Routes
app.use('/api/auth', authRoutes);
app.use('/api/users', usersRoutes);
app.use('/api/projects', projectsRoutes);
app.use('/api/tasks', tasksRoutes);
app.use('/api', timerRoutes);

// Debug: Log all registered routes
console.log('=== ALL ROUTES REGISTERED ===');
console.log('Registered routes:');
console.log('  POST /api/tasks');
console.log('  PATCH /api/tasks/:id');
console.log('  PATCH /api/tasks/:id/status');
console.log('  POST /api/tasks/:id/timer/start');
console.log('  POST /api/tasks/:id/timer/stop');
console.log('  GET /api/tasks/:id/timer');

// Set io instance for timer controller
setIoInstance(io);

// Socket.io connection
io.on('connection', (socket) => {
  setupSocketHandlers(socket, io);
});

const PORT = process.env.PORT || 3001;

// Cleanup stale timers on server startup
cleanupStaleTimers()
    .then(count => {
        if (count > 0) {
            console.log(`Cleaned up ${count} stale timer(s) on startup`);
        }
    })
    .catch(error => {
        console.error('Error cleaning up stale timers on startup:', error);
    });

// Optional: Run cleanup every hour
setInterval(() => {
    cleanupStaleTimers()
        .then(count => {
            if (count > 0) {
                console.log(`Cleaned up ${count} stale timer(s)`);
            }
        })
        .catch(error => {
            console.error('Error cleaning up stale timers:', error);
        });
}, 60 * 60 * 1000); // Every hour

httpServer.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});