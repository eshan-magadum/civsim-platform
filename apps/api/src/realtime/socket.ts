import { Server as HttpServer } from 'http';
import { Server as SocketIOServer } from 'socket.io';
import { verifyAccessToken } from '../utils/auth';

let io: SocketIOServer | null = null;
const onlineUsers = new Map<string, Set<string>>();

export function attachSocketIO(httpServer: HttpServer, origins: string[]) {
  io = new SocketIOServer(httpServer, {
    cors: {
      origin: origins,
      credentials: true,
    },
  });

  io.use((socket, next) => {
    const token = socket.handshake.auth?.token as string | undefined;
    if (!token) {
      return next(); // Allow anonymous read-only market/world room subscriptions
    }
    try {
      const user = verifyAccessToken(token);
      socket.data.user = user;
      next();
    } catch {
      next();
    }
  });

  io.on('connection', (socket) => {
    const user = socket.data.user as { sub: string; username: string } | undefined;
    if (user) {
      socket.join(`user:${user.sub}`);
      const sockets = onlineUsers.get(user.sub) ?? new Set<string>();
      sockets.add(socket.id);
      onlineUsers.set(user.sub, sockets);
      io?.emit('presence:count', { online: onlineUsers.size });
    }

    socket.on('join:channel', (channelId: string) => {
      if (typeof channelId === 'string' && channelId.length < 64) {
        socket.join(`channel:${channelId}`);
      }
    });

    socket.on('leave:channel', (channelId: string) => {
      if (typeof channelId === 'string') {
        socket.leave(`channel:${channelId}`);
      }
    });

    socket.on('join:market', (symbol: string) => {
      if (typeof symbol === 'string' && symbol.length <= 10) {
        socket.join(`market:${symbol.toUpperCase()}`);
      }
    });

    socket.on('leave:market', (symbol: string) => {
      if (typeof symbol === 'string') {
        socket.leave(`market:${symbol.toUpperCase()}`);
      }
    });

    socket.on('disconnect', () => {
      if (user) {
        const sockets = onlineUsers.get(user.sub);
        if (sockets) {
          sockets.delete(socket.id);
          if (sockets.size === 0) {
            onlineUsers.delete(user.sub);
          }
        }
        io?.emit('presence:count', { online: onlineUsers.size });
      }
    });
  });

  return io;
}

export function getIO(): SocketIOServer | null {
  return io;
}

export function getOnlineUserCount(): number {
  return onlineUsers.size;
}

export function emitToChannel(channelId: string, event: string, payload: unknown) {
  io?.to(`channel:${channelId}`).emit(event, payload);
}

export function emitToUser(userId: string, event: string, payload: unknown) {
  io?.to(`user:${userId}`).emit(event, payload);
}

export function emitToMarket(symbol: string, event: string, payload: unknown) {
  io?.to(`market:${symbol.toUpperCase()}`).emit(event, payload);
}

export function emitGlobal(event: string, payload: unknown) {
  io?.emit(event, payload);
}
