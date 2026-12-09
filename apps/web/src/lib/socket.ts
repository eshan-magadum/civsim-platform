'use client';

import { io, Socket } from 'socket.io-client';
import { API_BASE, getAccessToken } from './api';

let socketInstance: Socket | null = null;

export function getSocket(): Socket {
  if (!socketInstance) {
    socketInstance = io(API_BASE, {
      auth: { token: getAccessToken() || undefined },
      transports: ['websocket', 'polling'],
      withCredentials: true,
    });
  }
  return socketInstance;
}

export function resetSocket() {
  if (socketInstance) {
    socketInstance.disconnect();
    socketInstance = null;
  }
}
