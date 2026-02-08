import { useDraggable } from '@dnd-kit/core';
import { CSS } from '@dnd-kit/utilities';
import { useTimer } from '../../hooks/useTimer';
import { formatSeconds } from '../../utils/formatTime';
import ActiveWorkers from './ActiveWorkers';
import { useAuth } from '../../contexts/AuthContext';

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
        user: User;
    }>;
    currentTotalSeconds?: number;
}

interface TaskCardProps {
    task: Task;
    onStatusChange: (taskId: string, newStatus: 'TODO' | 'IN_PROGRESS' | 'DONE') => void;
}

const TaskCard = ({ task, onStatusChange }: TaskCardProps) => {
    const { user } = useAuth();
    const {
        attributes,
        listeners,
        setNodeRef,
        transform,
        isDragging,
    } = useDraggable({
        id: task.id,
    });

    // Use timer hook
    const {
        activeTimers,
        isRunning,
        currentTime,
        startTimer,
        stopTimer,
        isLoading,
    } = useTimer(task.id, task);

    const style = {
        transform: CSS.Translate.toString(transform),
        opacity: isDragging ? 0.5 : 1,
    };

    const getInitials = (name: string) => {
        return name
            .split(' ')
            .map(n => n[0])
            .join('')
            .toUpperCase()
            .slice(0, 2);
    };

    const truncateDescription = (text: string | null, maxLength: number = 100) => {
        if (!text) return null;
        if (text.length <= maxLength) return text;
        return text.substring(0, maxLength) + '...';
    };

    const handleTimerClick = async (e: React.MouseEvent) => {
        console.log('=== TIMER BUTTON CLICKED - HANDLER START ===');
        e.stopPropagation(); // Prevent drag, but DON'T prevent default
        console.log('Task ID:', task.id);
        console.log('Task Status:', task.status);
        console.log('Is Running:', isRunning);
        console.log('Is Loading:', isLoading);
        console.log('Button disabled?', isLoading || task.status === 'DONE');

        if (isLoading || task.status === 'DONE') {
            console.warn('Button is disabled, ignoring click');
            return;
        }

        if (isRunning) {
            console.log('Stopping timer...');
            await stopTimer();
        } else {
            console.log('Starting timer...');
            await startTimer();
        }
    };

    return (
        <div
            ref={setNodeRef}
            style={style}
            {...listeners}
            {...attributes}
            className={`card p-4 cursor-grab active:cursor-grabbing hover:border-blue-500/50 transition-all duration-200 group ${isDragging ? 'ring-2 ring-blue-500' : ''} ${isRunning ? 'border-green-500/50 bg-green-500/5' : ''}`}
        >
            {/* Task Title */}
            <h4 className="font-semibold text-white mb-2 group-hover:text-blue-400 transition-colors">
                {task.title}
            </h4>

            {/* Task Description */}
            {task.description && (
                <p className="text-sm text-gray-400 mb-3 line-clamp-2">
                    {truncateDescription(task.description, 80)}
                </p>
            )}

            {/* Timer Display */}
            <div className="mb-3 p-2 rounded-lg bg-slate-700/30 border border-slate-600/50">
                <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-2">
                        <svg className="w-4 h-4 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                        </svg>
                        <span className="text-xs text-gray-400">Time Tracked</span>
                    </div>
                    <span className={`text-lg font-mono font-bold ${isRunning ? 'text-green-400' : 'text-gray-300'}`}>
                        {formatSeconds(currentTime)}
                    </span>
                </div>

                {/* Active Workers */}
                {activeTimers.length > 0 && (
                    <div className="mt-2 pt-2 border-t border-slate-600/50">
                        <ActiveWorkers activeTimers={activeTimers} currentUserId={user?.id} />
                    </div>
                )}

                {/* Start/Stop Button */}
                <button
                    type="button"
                    onClick={(e) => {
                        handleTimerClick(e);
                    }}
                    onPointerDown={(e) => {
                        // Stop pointer events from reaching draggable - dnd-kit uses pointer events
                        e.stopPropagation();
                    }}
                    onMouseDown={(e) => {
                        // Also stop mouse events for browsers that use them
                        e.stopPropagation();
                    }}
                    onTouchStart={(e) => {
                        // Stop touch events for mobile devices
                        e.stopPropagation();
                    }}
                    disabled={isLoading || task.status === 'DONE'}
                    className={`mt-2 w-full px-3 py-1.5 rounded text-xs font-medium transition-all ${isRunning
                        ? 'bg-red-500/20 hover:bg-red-500/30 text-red-400 border border-red-500/30'
                        : 'bg-blue-500/20 hover:bg-blue-500/30 text-blue-400 border border-blue-500/30'
                        } disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2`}
                >
                    {isLoading ? (
                        <>
                            <div className="spinner w-3 h-3"></div>
                            <span>Loading...</span>
                        </>
                    ) : isRunning ? (
                        <>
                            <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 10a1 1 0 011-1h4a1 1 0 011 1v4a1 1 0 01-1 1h-4a1 1 0 01-1-1v-4z" />
                            </svg>
                            <span>Stop Timer</span>
                        </>
                    ) : (
                        <>
                            <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14.752 11.168l-3.197-2.132A1 1 0 0010 9.87v4.263a1 1 0 001.555.832l3.197-2.132a1 1 0 000-1.664z" />
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                            </svg>
                            <span>Start Timer</span>
                        </>
                    )}
                </button>
            </div>

            {/* Assignees */}
            {task.assignments.length > 0 && (
                <div className="flex items-center gap-2 mb-3">
                    <div className="flex -space-x-2">
                        {task.assignments.slice(0, 3).map((assignment) => (
                            <div
                                key={assignment.id}
                                className="w-8 h-8 rounded-full bg-gradient-to-br from-blue-500 to-purple-600 flex items-center justify-center text-white text-xs font-semibold border-2 border-slate-800 shadow-sm"
                                title={assignment.user.name}
                            >
                                {getInitials(assignment.user.name)}
                            </div>
                        ))}
                        {task.assignments.length > 3 && (
                            <div className="w-8 h-8 rounded-full bg-slate-700 flex items-center justify-center text-white text-xs font-semibold border-2 border-slate-800">
                                +{task.assignments.length - 3}
                            </div>
                        )}
                    </div>
                    <span className="text-xs text-gray-500">
                        {task.assignments.length} {task.assignments.length === 1 ? 'assignee' : 'assignees'}
                    </span>
                </div>
            )}

            {/* Status Change Dropdown */}
            <div className="flex items-center justify-between pt-3 border-t border-slate-700/50">
                <span className="text-xs text-gray-500">
                    {new Date(task.createdAt).toLocaleDateString('en-US', {
                        month: 'short',
                        day: 'numeric'
                    })}
                </span>
                <select
                    value={task.status}
                    onChange={(e) => onStatusChange(task.id, e.target.value as 'TODO' | 'IN_PROGRESS' | 'DONE')}
                    className="text-xs bg-slate-700/50 border border-slate-600 rounded px-2 py-1 text-gray-300 hover:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500 cursor-pointer"
                    onClick={(e) => e.stopPropagation()}
                    onMouseDown={(e) => e.stopPropagation()}
                >
                    <option value="TODO">To Do</option>
                    <option value="IN_PROGRESS">In Progress</option>
                    <option value="DONE">Done</option>
                </select>
            </div>
        </div>
    );
};

export default TaskCard;
