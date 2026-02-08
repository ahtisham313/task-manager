import { useState, useEffect, useRef, useCallback } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { getSocket } from '../services/socket';
import api from '../services/api';
import type { Socket } from 'socket.io-client';

interface User {
    id: string;
    name: string;
    email: string;
}

interface ActiveTimer {
    id: string;
    userId: string;
    startedAt: string;
    user: User;
}

interface Task {
    id: string;
    title: string;
    description: string | null;
    status: 'TODO' | 'IN_PROGRESS' | 'DONE';
    projectId: string;
    assignments: any[];
    createdAt: string;
    updatedAt: string;
    accumulatedSeconds?: number;
    activeTimers?: ActiveTimer[];
    currentTotalSeconds?: number;
}

interface UseTimerReturn {
    activeTimers: ActiveTimer[];
    accumulatedSeconds: number;
    isRunning: boolean;
    currentTime: number;
    startTimer: () => Promise<void>;
    stopTimer: () => Promise<void>;
    isLoading: boolean;
}

export const useTimer = (taskId: string, initialTask: Task): UseTimerReturn => {
    const { user } = useAuth();
    const [activeTimers, setActiveTimers] = useState<ActiveTimer[]>(initialTask.activeTimers || []);
    const [accumulatedSeconds, setAccumulatedSeconds] = useState(initialTask.accumulatedSeconds || 0);
    const [isRunning, setIsRunning] = useState(false);
    const [isLoading, setIsLoading] = useState(false);
    const [currentTime, setCurrentTime] = useState(initialTask.currentTotalSeconds || initialTask.accumulatedSeconds || 0);
    const socketRef = useRef<Socket | null>(null);
    const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
    const hasFetchedRef = useRef(false);
    const activeTimersRef = useRef<ActiveTimer[]>(activeTimers);
    const accumulatedSecondsRef = useRef<number>(accumulatedSeconds);
    const projectIdRef = useRef<string>(initialTask.projectId);
    const hasJoinedRoomRef = useRef(false);

    // Update projectId ref when task changes
    useEffect(() => {
        projectIdRef.current = initialTask.projectId;
    }, [initialTask.projectId]);

    // Fetch current timer state on mount (handle page refresh)
    useEffect(() => {
        const fetchTimerState = async () => {
            if (hasFetchedRef.current) return;

            try {
                const response = await api.get(`/tasks/${taskId}/timer`);
                const timerData = response.data;

                // Restore state from server
                setAccumulatedSeconds(timerData.accumulatedSeconds || 0);
                setActiveTimers(timerData.activeTimers || []);
                setCurrentTime(timerData.currentTotalSeconds || 0);

                // Check if current user has active timer
                if (user && timerData.activeTimers) {
                    const userTimer = timerData.activeTimers.find((t: ActiveTimer) => t.userId === user.id);
                    setIsRunning(!!userTimer);
                }

                hasFetchedRef.current = true;
            } catch (error) {
                console.error('Error fetching timer state:', error);
                // Use initial task data as fallback
                if (initialTask.accumulatedSeconds !== undefined) {
                    setAccumulatedSeconds(initialTask.accumulatedSeconds);
                }
                if (initialTask.activeTimers) {
                    setActiveTimers(initialTask.activeTimers);
                }
                if (initialTask.currentTotalSeconds !== undefined) {
                    setCurrentTime(initialTask.currentTotalSeconds);
                }
                hasFetchedRef.current = true;
            }
        };

        fetchTimerState();
    }, [taskId, user, initialTask]);

    // Initialize socket and join project room
    useEffect(() => {
        if (!user || !projectIdRef.current) return;

        const socket = getSocket({
            id: user.id,
            companyId: user.companyId,
            email: user.email,
        });

        if (!socket) {
            console.warn('Socket not available for timer');
            return;
        }

        socketRef.current = socket;

        const joinProjectRoom = () => {
            if (!hasJoinedRoomRef.current && projectIdRef.current) {
                console.log(`[TIMER] Joining project room: ${projectIdRef.current}`);
                socket.emit('join:project', { projectId: projectIdRef.current });
                hasJoinedRoomRef.current = true;
            }
        };

        // Join project room to receive timer updates
        if (socket.connected) {
            joinProjectRoom();
        } else {
            // Wait for connection before joining
            socket.once('connect', joinProjectRoom);
        }

        return () => {
            // Don't leave room on cleanup - let ProjectBoard handle that
            // Just clear the ref
            hasJoinedRoomRef.current = false;
        };
    }, [user]);

    // Check if current user is running timer
    useEffect(() => {
        if (user && activeTimers.length > 0) {
            const userTimer = activeTimers.find(timer => timer.userId === user.id);
            setIsRunning(!!userTimer);
        } else {
            setIsRunning(false);
        }
    }, [activeTimers, user]);

    // Keep refs in sync with state
    useEffect(() => {
        activeTimersRef.current = activeTimers;
        accumulatedSecondsRef.current = accumulatedSeconds;
    }, [activeTimers, accumulatedSeconds]);

    // Update current time every second when there are active timers
    useEffect(() => {
        // Clear any existing interval
        if (intervalRef.current) {
            clearInterval(intervalRef.current);
            intervalRef.current = null;
        }

        if (activeTimers.length > 0) {
            console.log(`[TIMER HOOK] Starting interval for task ${taskId} with ${activeTimers.length} active timer(s)`);
            // Start interval to update time every second
            intervalRef.current = setInterval(() => {
                // Use refs to get current values (avoid closure issues)
                const currentActiveTimers = activeTimersRef.current;
                const currentAccumulatedSeconds = accumulatedSecondsRef.current;

                // Calculate fresh time on each interval tick
                const now = Date.now();
                let activeElapsedSum = 0;

                for (const timer of currentActiveTimers) {
                    const startedAt = new Date(timer.startedAt).getTime();
                    const elapsed = Math.max(0, Math.floor((now - startedAt) / 1000));
                    activeElapsedSum += elapsed;
                }

                const newTime = currentAccumulatedSeconds + activeElapsedSum;
                setCurrentTime(newTime);
            }, 1000);
        } else {
            // No active timers, set to accumulated seconds
            console.log(`[TIMER HOOK] No active timers for task ${taskId}, setting time to accumulated: ${accumulatedSeconds}`);
            setCurrentTime(accumulatedSeconds);
        }

        return () => {
            if (intervalRef.current) {
                clearInterval(intervalRef.current);
                intervalRef.current = null;
            }
        };
    }, [activeTimers, accumulatedSeconds]);

    // Socket listeners
    useEffect(() => {
        const socket = socketRef.current;
        if (!socket) return;

        const handleTimerStarted = (data: {
            taskId: string;
            userId: string;
            userName: string;
            activeTimers: ActiveTimer[];
            currentTotalSeconds: number;
            status?: string;
        }) => {
            if (data.taskId === taskId) {
                setActiveTimers(data.activeTimers);
                setCurrentTime(data.currentTotalSeconds);
                // Update isRunning if this is the current user's timer
                if (user && data.userId === user.id) {
                    setIsRunning(true);
                }
            }
        };

        const handleTimerStopped = (data: {
            taskId: string;
            userId: string | null; // null means all timers were stopped (task moved to DONE/TODO)
            activeTimers: ActiveTimer[];
            accumulatedSeconds?: number;
            currentTotalSeconds: number;
        }) => {
            if (data.taskId === taskId) {
                // When timer stops, accumulatedSeconds is updated on the server
                // Use accumulatedSeconds from event if provided, otherwise use currentTotalSeconds
                const finalAccumulated = data.accumulatedSeconds !== undefined ? data.accumulatedSeconds : data.currentTotalSeconds;

                setActiveTimers(data.activeTimers);
                setAccumulatedSeconds(finalAccumulated);
                setCurrentTime(data.currentTotalSeconds);

                // Update isRunning based on whether current user still has a timer
                if (user) {
                    // If userId is null, it means all timers were stopped (task moved to DONE/TODO)
                    // Or check if current user's timer is NOT in the activeTimers list
                    if (data.userId === null || data.userId === user.id || !data.activeTimers.find(t => t.userId === user.id)) {
                        setIsRunning(false);
                    } else {
                        const userTimer = data.activeTimers.find(t => t.userId === user.id);
                        setIsRunning(!!userTimer);
                    }
                } else {
                    setIsRunning(false);
                }
            }
        };

        const handleTimerTick = (data: {
            taskId: string;
            currentTotalSeconds: number;
            activeTimers: ActiveTimer[];
        }) => {
            if (data.taskId === taskId) {
                // Update from server - this is the authoritative source
                // Timer ticks update currentTime and activeTimers, but NOT accumulatedSeconds
                // accumulatedSeconds only changes when a timer stops
                setCurrentTime(data.currentTotalSeconds);
                setActiveTimers(data.activeTimers);
            }
        };

        socket.on('timer:started', handleTimerStarted);
        socket.on('timer:stopped', handleTimerStopped);
        socket.on('timer:tick', handleTimerTick);

        return () => {
            socket.off('timer:started', handleTimerStarted);
            socket.off('timer:stopped', handleTimerStopped);
            socket.off('timer:tick', handleTimerTick);
        };
    }, [taskId]);

    // Start timer
    const startTimer = useCallback(async () => {
        if (!user || isLoading) return;

        if (!user) {
            alert('Cannot start timer: You must be logged in');
            return;
        }

        setIsLoading(true);
        try {
            const url = `/tasks/${taskId}/timer/start`;
            const token = localStorage.getItem('token');

            // Optimistic update - add timer immediately so UI updates
            const optimisticTimer: ActiveTimer = {
                id: `temp-${Date.now()}`,
                userId: user.id,
                startedAt: new Date().toISOString(),
                user: {
                    id: user.id,
                    name: user.name,
                    email: user.email,
                },
            };
            const newActiveTimers = [...activeTimers, optimisticTimer];
            setActiveTimers(newActiveTimers);
            setIsRunning(true);
            // Update refs immediately so interval can use them
            activeTimersRef.current = newActiveTimers;
            console.log('Optimistic update applied - timer should appear running');

            // Call API
            console.log('Sending POST request to:', url);
            const response = await api.post(url);
            console.log('=== TIMER START RESPONSE ===');
            console.log('Response status:', response.status);
            console.log('Response data:', response.data);
            const updatedTask = response.data.task;

            // Update with real data from server
            console.log('Updating state with server response:', updatedTask);
            const serverActiveTimers = updatedTask.activeTimers || [];
            setActiveTimers(serverActiveTimers);
            setAccumulatedSeconds(updatedTask.accumulatedSeconds || 0);
            setCurrentTime(updatedTask.currentTotalSeconds || 0);
            // Update refs immediately
            activeTimersRef.current = serverActiveTimers;
            accumulatedSecondsRef.current = updatedTask.accumulatedSeconds || 0;

            // Update task status if it changed (TODO -> IN_PROGRESS)
            if (updatedTask.status && updatedTask.status !== initialTask.status) {
                // Trigger a refresh of the task list - this will be handled by parent component
                // For now, we'll rely on socket events to update the UI
                console.log('Task status changed to:', updatedTask.status);
            }

            console.log('✅ Timer started successfully!');
            console.log('Active timers:', updatedTask.activeTimers?.length || 0);
            console.log('Current total seconds:', updatedTask.currentTotalSeconds || 0);
        } catch (error: any) {
            console.error('=== START TIMER ERROR ===');
            console.error('Error object:', error);
            console.error('Error message:', error.message);
            console.error('Error response:', error.response?.data);
            console.error('Error status:', error.response?.status);
            console.error('Error URL:', error.config?.url);
            console.error('Full error:', JSON.stringify(error.response?.data || error.message, null, 2));

            // Rollback optimistic update
            setActiveTimers(prev => prev.filter(t => t.userId !== user.id));
            setIsRunning(false);
            // Revert to previous state
            if (initialTask.activeTimers) {
                setActiveTimers(initialTask.activeTimers);
            }
            // Show error to user
            const errorMessage = error.response?.data?.message || error.message || 'Unknown error';
            alert(`Failed to start timer: ${errorMessage}`);
        } finally {
            setIsLoading(false);
            console.log('Timer start operation completed, isLoading set to false');
        }
    }, [taskId, user, isLoading, initialTask]);

    // Stop timer
    const stopTimer = useCallback(async () => {
        if (!user || isLoading) return;

        setIsLoading(true);
        try {
            // Optimistic update
            setActiveTimers(prev => prev.filter(t => t.userId !== user.id));
            setIsRunning(false);

            // Call API
            const response = await api.post(`/tasks/${taskId}/timer/stop`);
            const updatedTask = response.data.task;

            // Update with real data
            setActiveTimers(updatedTask.activeTimers || []);
            setAccumulatedSeconds(updatedTask.accumulatedSeconds || 0);
            setCurrentTime(updatedTask.currentTotalSeconds || 0);
        } catch (error: any) {
            console.error('Error stopping timer:', error);
            // Rollback - re-add timer if it was running
            if (isRunning) {
                const optimisticTimer: ActiveTimer = {
                    id: `temp-${Date.now()}`,
                    userId: user.id,
                    startedAt: new Date().toISOString(),
                    user: {
                        id: user.id,
                        name: user.name,
                        email: user.email,
                    },
                };
                setActiveTimers(prev => [...prev, optimisticTimer]);
                setIsRunning(true);
            }
        } finally {
            setIsLoading(false);
        }
    }, [taskId, user, isLoading, isRunning]);

    // Cleanup: Stop timer if running when component unmounts
    // NOTE: We DON'T stop the timer on unmount because:
    // 1. Multiple users can work on the same task
    // 2. User might refresh the page and timer should continue
    // 3. Timer cleanup is handled by server on disconnect
    // useEffect(() => {
    //     return () => {
    //         if (isRunning && user) {
    //             // Stop timer on unmount
    //             api.post(`/tasks/${taskId}/timer/stop`).catch(err => {
    //                 console.error('Error stopping timer on unmount:', err);
    //             });
    //         }
    //     };
    // }, [isRunning, taskId, user]);

    return {
        activeTimers,
        accumulatedSeconds,
        isRunning,
        currentTime,
        startTimer,
        stopTimer,
        isLoading,
    };
};

