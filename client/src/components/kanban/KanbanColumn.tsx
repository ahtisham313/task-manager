import { useDroppable } from '@dnd-kit/core';
import TaskCard from './TaskCard';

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
}

interface KanbanColumnProps {
    title: string;
    status: 'TODO' | 'IN_PROGRESS' | 'DONE';
    tasks: Task[];
    onAddTask: () => void;
    onStatusChange: (taskId: string, newStatus: 'TODO' | 'IN_PROGRESS' | 'DONE') => void;
}

const KanbanColumn = ({ title, status, tasks, onAddTask, onStatusChange }: KanbanColumnProps) => {
    const { setNodeRef, isOver } = useDroppable({
        id: status,
    });

    const getStatusColor = () => {
        switch (status) {
            case 'TODO':
                return 'border-blue-500/30 bg-blue-500/5';
            case 'IN_PROGRESS':
                return 'border-yellow-500/30 bg-yellow-500/5';
            case 'DONE':
                return 'border-green-500/30 bg-green-500/5';
            default:
                return 'border-slate-700/50';
        }
    };

    const getStatusIcon = () => {
        switch (status) {
            case 'TODO':
                return (
                    <svg className="w-5 h-5 text-blue-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
                    </svg>
                );
            case 'IN_PROGRESS':
                return (
                    <svg className="w-5 h-5 text-yellow-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                );
            case 'DONE':
                return (
                    <svg className="w-5 h-5 text-green-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                );
        }
    };

    return (
        <div className="flex flex-col h-full">
            {/* Column Header */}
            <div className={`card p-4 mb-4 border-2 ${getStatusColor()} ${isOver ? 'ring-2 ring-blue-500 ring-opacity-50' : ''}`}>
                <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                        {getStatusIcon()}
                        <div>
                            <h3 className="font-bold text-white">{title}</h3>
                            <p className="text-xs text-gray-400">{tasks.length} {tasks.length === 1 ? 'task' : 'tasks'}</p>
                        </div>
                    </div>
                </div>
            </div>

            {/* Tasks List - Droppable Area */}
            <div 
                ref={setNodeRef}
                className={`flex-1 space-y-3 min-h-[200px] transition-colors ${isOver ? 'bg-blue-500/10 rounded-lg p-2' : ''}`}
            >
                {tasks.length === 0 ? (
                    <div className="card p-8 text-center border-dashed border-2 border-slate-700/50">
                        <p className="text-gray-500 text-sm">No tasks</p>
                    </div>
                ) : (
                    tasks.map((task) => (
                        <TaskCard
                            key={task.id}
                            task={task}
                            onStatusChange={onStatusChange}
                        />
                    ))
                )}
            </div>

            {/* Add Task Button (only for TODO column) */}
            {status === 'TODO' && (
                <button
                    onClick={onAddTask}
                    className="mt-4 w-full px-4 py-3 rounded-lg border-2 border-dashed border-slate-700/50 hover:border-blue-500/50 text-gray-400 hover:text-blue-400 transition-colors flex items-center justify-center gap-2 font-medium"
                >
                    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6v6m0 0v6m0-6h6m-6 0H6" />
                    </svg>
                    Add Task
                </button>
            )}
        </div>
    );
};

export default KanbanColumn;
