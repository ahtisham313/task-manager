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

interface ActiveWorkersProps {
    activeTimers: ActiveTimer[];
    currentUserId?: string;
}

const ActiveWorkers = ({ activeTimers, currentUserId }: ActiveWorkersProps) => {
    const getInitials = (name: string) => {
        return name
            .split(' ')
            .map(n => n[0])
            .join('')
            .toUpperCase()
            .slice(0, 2);
    };

    if (activeTimers.length === 0) {
        return null;
    }

    const visibleTimers = activeTimers.slice(0, 3);
    const remainingCount = activeTimers.length - 3;

    return (
        <div className="flex items-center gap-2">
            <div className="flex -space-x-2">
                {visibleTimers.map((timer) => {
                    const isCurrentUser = timer.userId === currentUserId;
                    return (
                        <div
                            key={timer.id}
                            className="relative group"
                            title={timer.user.name}
                        >
                            <div
                                className={`w-8 h-8 rounded-full bg-gradient-to-br from-blue-500 to-purple-600 flex items-center justify-center text-white text-xs font-semibold border-2 border-slate-800 shadow-sm ${
                                    isCurrentUser ? 'ring-2 ring-green-400 ring-offset-2 ring-offset-slate-800' : ''
                                }`}
                            >
                                {getInitials(timer.user.name)}
                            </div>
                            {/* Pulsing indicator */}
                            {isCurrentUser && (
                                <div className="absolute -top-1 -right-1 w-3 h-3 bg-green-400 rounded-full animate-pulse border-2 border-slate-800"></div>
                            )}
                        </div>
                    );
                })}
                {remainingCount > 0 && (
                    <div
                        className="w-8 h-8 rounded-full bg-slate-700 flex items-center justify-center text-white text-xs font-semibold border-2 border-slate-800"
                        title={`${remainingCount} more ${remainingCount === 1 ? 'user' : 'users'} working`}
                    >
                        +{remainingCount}
                    </div>
                )}
            </div>
            <span className="text-xs text-gray-400">
                {activeTimers.length} {activeTimers.length === 1 ? 'worker' : 'workers'}
            </span>
        </div>
    );
};

export default ActiveWorkers;

