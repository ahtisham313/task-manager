import { io, Socket } from 'socket.io-client';

let socket: Socket | null = null;

export const getSocket = (user: { id: string; companyId: string; email: string }): Socket | null => {
    try {
        // Check if socket.io-client is available
        if (typeof io === 'undefined') {
            console.warn('socket.io-client not available');
            return null;
        }

        if (!socket || !socket.connected) {
            socket = io('http://localhost:3001', {
                auth: {
                    userId: user.id,
                    companyId: user.companyId,
                    email: user.email,
                },
                transports: ['websocket', 'polling'],
                reconnection: true,
                reconnectionDelay: 1000,
                reconnectionAttempts: 5,
                timeout: 5000,
            });

            socket.on('connect', () => {
                console.log('Socket connected:', socket?.id);
            });

            socket.on('disconnect', () => {
                console.log('Socket disconnected');
            });

            socket.on('error', (error) => {
                console.error('Socket error:', error);
            });

            socket.on('connect_error', (error) => {
                console.error('Socket connection error:', error);
            });
        }

        return socket;
    } catch (error) {
        console.error('Error creating socket:', error);
        // Return null instead of mock to avoid breaking the app
        return null;
    }
};

export const disconnectSocket = (): void => {
    try {
        if (socket) {
            socket.disconnect();
            socket = null;
        }
    } catch (error) {
        console.error('Error disconnecting socket:', error);
    }
};

