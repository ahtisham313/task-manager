import { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { DndContext, DragOverlay, closestCorners } from '@dnd-kit/core';
import { useAuth } from '../contexts/AuthContext';
import api from '../services/api';
import { getSocket, disconnectSocket } from '../services/socket';
import KanbanColumn from '../components/kanban/KanbanColumn';
import CreateTaskModal from '../components/kanban/CreateTaskModal';
import type { Socket } from 'socket.io-client';

interface User {
    id: string;
    name: string;
    email: string;
}

interface TaskAssignment {
    id: string;
    user: User;
}

interface Task {
    id: string;
    title: string;
    description: string | null;
    status: 'TODO' | 'IN_PROGRESS' | 'DONE';
    projectId: string;
    assignments: TaskAssignment[];
    createdAt: string;
    updatedAt: string;
    accumulatedSeconds?: number;
    activeTimers?: Array<{
        id: string;
        userId: string;
        startedAt: string;
        user: {
            id: string;
            name: string;
            email: string;
        };
    }>;
    currentTotalSeconds?: number;
}

interface Project {
    id: string;
    name: string;
    createdAt: string;
    creator: {
        id: string;
        name: string;
        email: string;
    };
}

const ProjectBoard = () => {
    const { id } = useParams<{ id: string }>();
    const navigate = useNavigate();
    const { logout, user } = useAuth();
    const [project, setProject] = useState<Project | null>(null);
    const [tasks, setTasks] = useState<Task[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
    const [activeTaskId, setActiveTaskId] = useState<string | null>(null);
    const [isDragging, setIsDragging] = useState(false);
    const socketRef = useRef<Socket | null>(null);
    const isLocalDragRef = useRef(false);

    useEffect(() => {
        if (id) {
            fetchProjectAndTasks();
        }

        return () => {
            // Cleanup socket on unmount
            if (socketRef.current) {
                disconnectSocket();
                socketRef.current = null;
            }
        };
    }, [id]);

    // Track if we've joined the project room to prevent duplicates
    const hasJoinedRef = useRef(false);

    // Setup socket connection and join project room
    useEffect(() => {
        if (!id || !user || !project) return;
        
        // Prevent duplicate joins
        if (hasJoinedRef.current) {
            console.log('Already joined project room, skipping duplicate join');
            return;
        }

        // Initialize socket asynchronously to not block rendering
        const initSocket = async () => {
            try {
                const socket = getSocket({
                    id: user.id,
                    companyId: user.companyId,
                    email: user.email,
                });

                // Only proceed if socket is valid
                if (!socket || typeof socket.emit !== 'function') {
                    console.warn('Socket not available, continuing without real-time updates');
                    return;
                }

                socketRef.current = socket;
                hasJoinedRef.current = true;

                console.log(`[PROJECT BOARD] Joining project room: ${id}`);
                // Join project room
                socket.emit('join:project', { projectId: id });

                socket.on('joined:project', () => {
                    console.log(`[PROJECT BOARD] Successfully joined project room: ${id}`);
                });

                socket.on('error', (error: { message: string }) => {
                    console.error('[PROJECT BOARD] Socket error:', error);
                });

                // Listen for task updates from other users
                socket.on('task:updated', (data: { taskId: string; newStatus: string; projectId: string }) => {
                    // Only update if this wasn't initiated by local drag
                    if (!isLocalDragRef.current) {
                        console.log('[PROJECT BOARD] Received task update:', data);
                        setTasks(prevTasks =>
                            prevTasks.map(task =>
                                task.id === data.taskId ? { ...task, status: data.newStatus as 'TODO' | 'IN_PROGRESS' | 'DONE' } : task
                            )
                        );
                    }
                });

                // Listen for timer started events to update task status
                socket.on('timer:started', (data: { taskId: string; status?: string; activeTimers: any[]; currentTotalSeconds: number }) => {
                    if (data.status) {
                        console.log('[PROJECT BOARD] Timer started, updating task status:', data);
                        setTasks(prevTasks =>
                            prevTasks.map(task =>
                                task.id === data.taskId ? { ...task, status: data.status as 'TODO' | 'IN_PROGRESS' | 'DONE', activeTimers: data.activeTimers, currentTotalSeconds: data.currentTotalSeconds } : task
                            )
                        );
                    }
                });

                // Listen for timer stopped events
                socket.on('timer:stopped', (data: { taskId: string; activeTimers: any[]; currentTotalSeconds: number }) => {
                    console.log('[PROJECT BOARD] Timer stopped, updating task:', data);
                    setTasks(prevTasks =>
                        prevTasks.map(task =>
                            task.id === data.taskId ? { ...task, activeTimers: data.activeTimers, currentTotalSeconds: data.currentTotalSeconds, accumulatedSeconds: data.currentTotalSeconds } : task
                        )
                    );
                });

                // Listen for timer ticks to update time
                socket.on('timer:tick', (data: { taskId: string; currentTotalSeconds: number; activeTimers: any[] }) => {
                    setTasks(prevTasks =>
                        prevTasks.map(task =>
                            task.id === data.taskId ? { ...task, currentTotalSeconds: data.currentTotalSeconds, activeTimers: data.activeTimers } : task
                        )
                    );
                });
            } catch (error) {
                console.error('[PROJECT BOARD] Error setting up socket:', error);
                hasJoinedRef.current = false;
                // Don't break the app if socket fails - continue without real-time updates
            }
        };

        initSocket();

        return () => {
            // Leave project room on cleanup
            const socket = socketRef.current;
            if (socket && typeof socket.emit === 'function' && id && hasJoinedRef.current) {
                try {
                    console.log(`[PROJECT BOARD] Leaving project room: ${id}`);
                    socket.emit('leave:project', { projectId: id });
                    hasJoinedRef.current = false;
                } catch (error) {
                    console.error('[PROJECT BOARD] Error leaving project room:', error);
                }
            }
        };
    }, [id, user?.id, project?.id]); // Only depend on IDs, not full objects

    const fetchProjectAndTasks = async () => {
        if (!id) return;

        try {
            setLoading(true);
            setError('');

            // Fetch project and tasks separately to get better error messages
            try {
                const projectResponse = await api.get(`/projects/${id}`);
                setProject(projectResponse.data);
            } catch (projectErr: any) {
                console.error('Failed to fetch project:', projectErr);
                setError(projectErr.response?.data?.message || 'Failed to load project');
                setLoading(false);
                return;
            }

            try {
                const tasksResponse = await api.get(`/projects/${id}/tasks`);
                const tasks = tasksResponse.data || [];
                
                // Fetch timer data for each task
                const tasksWithTimers = await Promise.all(
                    tasks.map(async (task: Task) => {
                        try {
                            const timerResponse = await api.get(`/tasks/${task.id}/timer`);
                            return {
                                ...task,
                                accumulatedSeconds: timerResponse.data.accumulatedSeconds || 0,
                                activeTimers: timerResponse.data.activeTimers || [],
                                currentTotalSeconds: timerResponse.data.currentTotalSeconds || 0,
                            };
                        } catch (err) {
                            // If timer fetch fails, use defaults
                            return {
                                ...task,
                                accumulatedSeconds: 0,
                                activeTimers: [],
                                currentTotalSeconds: 0,
                            };
                        }
                    })
                );
                
                setTasks(tasksWithTimers);
            } catch (tasksErr: any) {
                console.error('Failed to fetch tasks:', tasksErr);
                // Don't fail completely if tasks fail, just show empty tasks
                setTasks([]);
                console.warn('Tasks could not be loaded, but project loaded successfully');
            }
        } catch (err: any) {
            console.error('Unexpected error:', err);
            setError(err.response?.data?.message || 'Failed to load project');
        } finally {
            setLoading(false);
        }
    };

    const handleTaskCreated = () => {
        fetchProjectAndTasks();
    };

    const handleTaskStatusChange = async (taskId: string, newStatus: 'TODO' | 'IN_PROGRESS' | 'DONE') => {
        try {
            await api.patch(`/tasks/${taskId}/status`, { status: newStatus });
            // Update local state
            setTasks(prevTasks =>
                prevTasks.map(task =>
                    task.id === taskId ? { ...task, status: newStatus } : task
                )
            );
        } catch (err: any) {
            console.error('Failed to update task status:', err);
            // Revert on error
            fetchProjectAndTasks();
        }
    };

    const handleDragStart = (event: any) => {
        setActiveTaskId(event.active.id as string);
        setIsDragging(true);
    };

    const handleDragEnd = async (event: any) => {
        const { active, over } = event;
        setIsDragging(false);
        setActiveTaskId(null);

        if (!over || !id) return;

        const taskId = active.id as string;
        const newStatus = over.id as 'TODO' | 'IN_PROGRESS' | 'DONE';

        // Find the task to check current status
        const task = tasks.find(t => t.id === taskId);
        if (!task) return;

        // If dragging to same status, do nothing
        if (task.status === newStatus) {
            return;
        }

        // Optimistic update
        const previousTasks = [...tasks];
        setTasks(prevTasks =>
            prevTasks.map(t =>
                t.id === taskId ? { ...t, status: newStatus } : t
            )
        );

        // Mark as local drag to prevent socket update
        isLocalDragRef.current = true;

        try {
            // Update via API
            await api.patch(`/tasks/${taskId}/status`, { status: newStatus });

            // Emit socket event for other users
            if (socketRef.current && typeof socketRef.current.emit === 'function') {
                try {
                    socketRef.current.emit('task:moved', {
                        taskId,
                        newStatus,
                        projectId: id,
                    });
                } catch (socketError) {
                    console.error('Error emitting socket event:', socketError);
                    // Continue even if socket fails
                }
            }
        } catch (err: any) {
            console.error('Failed to update task status:', err);
            // Rollback on error
            setTasks(previousTasks);
        } finally {
            // Reset flag after a short delay to allow socket event to process
            setTimeout(() => {
                isLocalDragRef.current = false;
            }, 100);
        }
    };

    const todoTasks = tasks.filter(task => task.status === 'TODO');
    const inProgressTasks = tasks.filter(task => task.status === 'IN_PROGRESS');
    const doneTasks = tasks.filter(task => task.status === 'DONE');

    const activeTask = activeTaskId ? tasks.find(t => t.id === activeTaskId) : null;

    if (loading) {
        return (
            <div className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 flex items-center justify-center">
                <div className="flex flex-col items-center gap-4">
                    <div className="spinner w-12 h-12"></div>
                    <p className="text-gray-400">Loading project...</p>
                </div>
            </div>
        );
    }

    if (error || !project) {
        return (
            <div className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 flex items-center justify-center p-4">
                <div className="card p-8 text-center max-w-md">
                    <div className="w-16 h-16 rounded-full bg-red-500/20 flex items-center justify-center mb-4 mx-auto">
                        <svg className="w-8 h-8 text-red-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                        </svg>
                    </div>
                    <h2 className="text-2xl font-bold text-white mb-2">Error</h2>
                    <p className="text-gray-400 mb-6">{error || 'Project not found'}</p>
                    <button
                        onClick={() => navigate('/dashboard')}
                        className="btn-primary px-6 py-3 inline-flex items-center gap-2"
                    >
                        <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
                        </svg>
                        Back to Dashboard
                    </button>
                </div>
            </div>
        );
    }

    return (
        <DndContext
            collisionDetection={closestCorners}
            onDragStart={handleDragStart}
            onDragEnd={handleDragEnd}
        >
            <div className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900">
                {/* Top Navigation */}
                <nav className="glass-effect border-b border-slate-700/50 sticky top-0 z-50">
                    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                        <div className="flex justify-between items-center h-16">
                            <div className="flex items-center gap-4">
                                <button
                                    onClick={() => navigate('/dashboard')}
                                    className="w-10 h-10 rounded-lg flex items-center justify-center text-gray-400 hover:text-white hover:bg-slate-700/50 transition-colors"
                                >
                                    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
                                    </svg>
                                </button>
                                <div className="flex items-center gap-3">
                                    <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-600 to-purple-600 flex items-center justify-center font-bold text-white shadow-lg shadow-blue-500/25">
                                        TM
                                    </div>
                                    <div>
                                        <span className="font-bold text-xl text-white">{project.name}</span>
                                        <p className="text-xs text-gray-400 hidden sm:block">Kanban Board</p>
                                    </div>
                                </div>
                            </div>

                            <div className="flex items-center gap-4">
                                <button
                                    onClick={logout}
                                    className="px-4 py-2 rounded-lg text-sm font-medium text-gray-300 hover:text-white hover:bg-slate-700/50 transition-all duration-200 border border-slate-700/50 hover:border-slate-600 flex items-center gap-2"
                                >
                                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
                                    </svg>
                                    Sign Out
                                </button>
                            </div>
                        </div>
                    </div>
                </nav>

                {/* Main Content */}
                <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
                    {/* Kanban Board */}
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                        <KanbanColumn
                            title="To Do"
                            status="TODO"
                            tasks={todoTasks}
                            onAddTask={() => setIsCreateModalOpen(true)}
                            onStatusChange={handleTaskStatusChange}
                        />
                        <KanbanColumn
                            title="In Progress"
                            status="IN_PROGRESS"
                            tasks={inProgressTasks}
                            onAddTask={() => setIsCreateModalOpen(true)}
                            onStatusChange={handleTaskStatusChange}
                        />
                        <KanbanColumn
                            title="Done"
                            status="DONE"
                            tasks={doneTasks}
                            onAddTask={() => setIsCreateModalOpen(true)}
                            onStatusChange={handleTaskStatusChange}
                        />
                    </div>
                </main>

                {/* Drag Overlay */}
                <DragOverlay>
                    {activeTask ? (
                        <div className="card p-4 opacity-90 rotate-3 scale-105">
                            <h4 className="font-semibold text-white mb-2">{activeTask.title}</h4>
                            {activeTask.description && (
                                <p className="text-sm text-gray-400 line-clamp-2">{activeTask.description}</p>
                            )}
                        </div>
                    ) : null}
                </DragOverlay>

                {/* Create Task Modal */}
                <CreateTaskModal
                    isOpen={isCreateModalOpen}
                    onClose={() => setIsCreateModalOpen(false)}
                    onTaskCreated={handleTaskCreated}
                    projectId={id!}
                />
            </div>
        </DndContext>
    );
};

export default ProjectBoard;
