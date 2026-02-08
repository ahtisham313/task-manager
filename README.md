# 🚀 Real-time Collaborative Task Management System

A production-ready, full-stack Kanban task management application features real-time collaboration, multi-user time tracking, and atomic data integrity. Built with **React 19**, **Node.js**, **PostgreSQL**, and **Socket.IO**.

---

## 🌟 Key Features

### 1. 🔐 Authentication & Multi-Tenancy
*   **Company-Client Model**: Users register under a specific Company (or create a new one). All data is strictly scoped to the user's company.
*   **Secure Auth**: JWT-based authentication with `zod` validation and `bcrypt` password hashing.
*   **Context API**: Global `AuthContext` manages user sessions and seamless re-authentication on page reloads.

### 2. ⏱️ Advanced Multi-User Timer System
*   **Concurrent Tracking**: Multiple users can track time on the *same task* simultaneously without conflicts.
*   **Robust Data Model**:
    *   **`accumulatedSeconds`**: Stores historically saved time.
    *   **`ActiveTimer`**: Tracks live sessions separately.
    *   **Total Time Calculation**: `accumulatedSeconds + ∑(current_time - active_timer_start)`.
*   **Server-Side Reliability**: Timers continue "running" even if the server restarts, as start times are persisted in PostgreSQL.
*   **Real-time Ticks**: Socket.IO broadcasts timer updates every second to all users in the project.

### 3. 📋 Kanban Board & Task Management
*   **Drag and Drop**: Smooth interactive board using `@dnd-kit`.
*   **Optimistic Updates**: UI updates instantly when moving cards, while background sync ensures server consistency.
*   **Real-time Sync**: When User A moves a card, User B sees it move instantly via WebSocket events (`task:moved`).

---

## 🛠️ Technology Stack

### Frontend (`/client`)
| Technology | Usage |
|:---|:---|
| **React 19** | Core UI library (Vite bundler) |
| **Tailwind CSS 4** | Utility-first styling |
| **Socekt.IO Client** | Real-time bidirectional communication |
| **@dnd-kit** | Accessible, lightweight drag & drop |
| **Axios** | HTTP requests with interceptors |
| **React Router 7** | Client-side routing |

### Backend (`/server`)
| Technology | Usage |
|:---|:---|
| **Node.js & Express** | RESTful API server |
| **PostgreSQL** | Relational Database |
| **Prisma ORM** | Type-safe database access & migrations |
| **Socket.IO Server** | WebSocket server with Room support |
| **Zod / Joi** | Input validation (implicit in logic) |

---

## 📂 Repository Structure

```
task-management/
├── client/                 # Frontend
│   ├── src/
│   │   ├── components/     # Atomic UI components
│   │   │   ├── kanban/     # TaskCard, Column, Board
│   │   │   └── ui/         # Generic UI elements
│   │   ├── contexts/       # AuthContext, ThemeContext
│   │   ├── hooks/          # Custom Hooks (useTimer, useSocket)
│   │   ├── services/       # API & Socket service layers
│   │   └── pages/          # Route views (Register, Dashboard)
│   └── ...
│
└── server/                 # Backend
    ├── prisma/             # Schema & Migrations
    ├── src/
    │   ├── controllers/    # Route Logic (Auth, Tasks, Timer)
    │   ├── middleware/     # Auth checks, error handling
    │   ├── routes/         # API Endpoint definitions
    │   ├── services/       # Business Logic (TimerService)
    │   └── sockets/        # Event Handlers (join:project, timer:tick)
    └── ...
```

---

## 🚀 Getting Started Guide

### Prerequisites
*   Node.js v18+
*   PostgreSQL running locally or in cloud

### 1. Database Setup
Create a PostgreSQL database.
```bash
createdb task_management
```

### 2. Backend Setup
```bash
cd server
npm install

# Configure Environment
# Create .env and add:
# DATABASE_URL="postgresql://user:pass@localhost:5432/task_management?schema=public"
# JWT_SECRET="your-secure-secret"
# PORT=3001

# Run Migrations
npx prisma migrate dev --name init

# Start Server
npm run dev
```

### 3. Frontend Setup
```bash
cd client
npm install

# Start Client
npm run dev
```
Access the app at `http://localhost:5173`.

---

## 📡 API Documentation (Key Endpoints)

### Authentication
*   `POST /api/auth/register` - Register a new user & create/join company.
*   `POST /api/auth/login` - Login and receive JWT.
*   `GET /api/auth/companies` - List available companies.

### Tasks
*   `GET /api/tasks?projectId=...` - Fetch tasks for a project.
*   `POST /api/tasks` - Create a new task.
*   `PATCH /api/tasks/:id/status` - Move task (triggers socket event).

### Timers
*   `POST /api/tasks/:id/timer/start` - Start tracking time.
*   `POST /api/tasks/:id/timer/stop` - Stop tracking and save time.

---

## 🏗️ Architecture Deep Dive

### Real-Time Strategy
We use a **Room-based** architecture for scaling.
1.  **Join Room**: When a user enters a project page, the socket client emits `join:project`.
2.  **Room Assignment**: The server adds the socket to `project:{projectId}` room.
3.  **Broadcasting**:
    *   `task:moved` -> Broadcast to `project:{projectId}` (except sender).
    *   `timer:tick` -> Server interval broadcasts time updates to the room every second.

### Atomic Data Integrity
We utilize **Prisma Transactions** (`$transaction`) for critical operations.
*   **User Registration**: Atomically creates `User` AND `Company`. If one fails, both roll back.
*   **Stop Timer**: Atomically:
    1.  Calculates elapsed time.
    2.  Updates `Task.accumulatedSeconds`.
    3.  Deletes `ActiveTimer` record.
    *This guarantees no "zombie" timers exist and time is never lost.*

---

## 🚢 Deployment

### Production Build
1.  **Frontend**: `cd client && npm run build` -> outputs to `/dist`.
2.  **Backend**: `cd server && npm run build` -> outputs to `/dist`.

### Deployment Checklist
*   [ ] Set `NODE_ENV=production`.
*   [ ] Use a process manager like **PM2** for the Node server.
*   [ ] Configure Nginx/Apache to serve frontend static files and reverse-proxy `/api` to port 3001.
*   [ ] Use a managed Redis adapter for Socket.IO if scaling to multiple server instances.

---
*Built by a collaborative AI Agent & User Team.*
