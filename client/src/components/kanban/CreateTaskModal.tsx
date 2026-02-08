import React, { useState, useEffect } from 'react';
import api from '../../services/api';

interface User {
    id: string;
    name: string;
    email: string;
}

interface CreateTaskModalProps {
    isOpen: boolean;
    onClose: () => void;
    onTaskCreated: () => void;
    projectId: string;
}

const CreateTaskModal = ({ isOpen, onClose, onTaskCreated, projectId }: CreateTaskModalProps) => {
    const [title, setTitle] = useState('');
    const [description, setDescription] = useState('');
    const [assigneeIds, setAssigneeIds] = useState<string[]>([]);
    const [users, setUsers] = useState<User[]>([]);
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);
    const [loadingUsers, setLoadingUsers] = useState(false);

    useEffect(() => {
        if (isOpen) {
            fetchUsers();
        }
    }, [isOpen]);

    const fetchUsers = async () => {
        try {
            setLoadingUsers(true);
            const response = await api.get('/users/company');
            setUsers(response.data);
        } catch (err: any) {
            console.error('Failed to fetch users:', err);
        } finally {
            setLoadingUsers(false);
        }
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError('');

        if (title.trim().length < 3) {
            setError('Task title must be at least 3 characters');
            return;
        }

        setLoading(true);

        try {
            const payload: any = {
                title: title.trim(),
                description: description.trim() || null,
                projectId,
            };

            // Only include assigneeIds if there are any
            if (assigneeIds.length > 0) {
                payload.assigneeIds = assigneeIds;
            }

            console.log('Creating task with payload:', payload);
            
            const response = await api.post('/tasks', payload);
            console.log('Task created successfully:', response.data);
            
            // Reset form
            setTitle('');
            setDescription('');
            setAssigneeIds([]);
            onTaskCreated();
            onClose();
        } catch (err: any) {
            console.error('Error creating task:', err);
            console.error('Error response:', err.response?.data);
            const errorMessage = err.response?.data?.message || err.message || 'Failed to create task';
            setError(errorMessage);
        } finally {
            setLoading(false);
        }
    };

    const handleClose = () => {
        if (!loading) {
            setTitle('');
            setDescription('');
            setAssigneeIds([]);
            setError('');
            onClose();
        }
    };

    const toggleAssignee = (userId: string) => {
        setAssigneeIds(prev =>
            prev.includes(userId)
                ? prev.filter(id => id !== userId)
                : [...prev, userId]
        );
    };

    if (!isOpen) return null;

    return (
        <div className="modal-backdrop" onClick={handleClose}>
            <div className="modal-content" onClick={(e) => e.stopPropagation()}>
                <div className="p-6">
                    {/* Header */}
                    <div className="flex items-center justify-between mb-6">
                        <div>
                            <h2 className="text-2xl font-bold text-white mb-1">Create New Task</h2>
                            <p className="text-sm text-gray-400">Add a task to your project</p>
                        </div>
                        <button
                            onClick={handleClose}
                            disabled={loading}
                            className="w-8 h-8 rounded-lg flex items-center justify-center text-gray-400 hover:text-white hover:bg-slate-700/50 transition-colors disabled:opacity-50"
                        >
                            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                            </svg>
                        </button>
                    </div>

                    {/* Error Message */}
                    {error && (
                        <div className="error-message mb-4 flex items-center gap-2">
                            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                            </svg>
                            {error}
                        </div>
                    )}

                    {/* Form */}
                    <form onSubmit={handleSubmit} className="space-y-6">
                        {/* Title */}
                        <div>
                            <label className="block text-gray-300 text-sm font-medium mb-2">
                                Task Title <span className="text-red-400">*</span>
                            </label>
                            <input
                                type="text"
                                value={title}
                                onChange={(e) => setTitle(e.target.value)}
                                className="input-field"
                                placeholder="Enter task title"
                                required
                                minLength={3}
                                autoFocus
                                disabled={loading}
                            />
                            <p className="mt-1 text-xs text-gray-500">Must be at least 3 characters</p>
                        </div>

                        {/* Description */}
                        <div>
                            <label className="block text-gray-300 text-sm font-medium mb-2">
                                Description
                            </label>
                            <textarea
                                value={description}
                                onChange={(e) => setDescription(e.target.value)}
                                className="input-field min-h-[100px] resize-none"
                                placeholder="Enter task description (optional)"
                                disabled={loading}
                            />
                        </div>

                        {/* Assignees */}
                        <div>
                            <label className="block text-gray-300 text-sm font-medium mb-2">
                                Assignees
                            </label>
                            {loadingUsers ? (
                                <div className="flex items-center justify-center py-8">
                                    <div className="spinner w-6 h-6"></div>
                                </div>
                            ) : users.length === 0 ? (
                                <p className="text-sm text-gray-500 py-4">No users available</p>
                            ) : (
                                <div className="space-y-2 max-h-48 overflow-y-auto">
                                    {users.map((user) => (
                                        <label
                                            key={user.id}
                                            className="flex items-center gap-3 p-3 rounded-lg bg-slate-700/30 border border-slate-600/50 hover:bg-slate-700/50 cursor-pointer transition-colors"
                                        >
                                            <input
                                                type="checkbox"
                                                checked={assigneeIds.includes(user.id)}
                                                onChange={() => toggleAssignee(user.id)}
                                                disabled={loading}
                                                className="w-4 h-4 rounded border-slate-600 bg-slate-700 text-blue-600 focus:ring-blue-500 focus:ring-2"
                                            />
                                            <div className="flex-1">
                                                <p className="text-sm font-medium text-white">{user.name}</p>
                                                <p className="text-xs text-gray-400">{user.email}</p>
                                            </div>
                                        </label>
                                    ))}
                                </div>
                            )}
                        </div>

                        {/* Actions */}
                        <div className="flex gap-3 pt-2">
                            <button
                                type="button"
                                onClick={handleClose}
                                className="btn-secondary flex-1"
                                disabled={loading}
                            >
                                Cancel
                            </button>
                            <button
                                type="submit"
                                disabled={loading || title.trim().length < 3}
                                className="btn-primary flex-1 flex items-center justify-center gap-2"
                            >
                                {loading ? (
                                    <>
                                        <div className="spinner w-4 h-4"></div>
                                        <span>Creating...</span>
                                    </>
                                ) : (
                                    <>
                                        <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6v6m0 0v6m0-6h6m-6 0H6" />
                                        </svg>
                                        <span>Create Task</span>
                                    </>
                                )}
                            </button>
                        </div>
                    </form>
                </div>
            </div>
        </div>
    );
};

export default CreateTaskModal;

