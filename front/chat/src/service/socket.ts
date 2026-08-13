// src/service/socket.ts

import { io, Socket } from "socket.io-client";

let socket: Socket | null = null;
let currentToken: string | null = null;
const joinedChats = new Set<string>();

export const connectSocket = (token: string) => {
  // Keep one Socket instance for the lifetime of the session. This is
  // important because chat components subscribe to that instance; replacing
  // it during token refresh would silently remove their event listeners.
  if (socket) {
    if (currentToken === token) {
      if (!socket.connected && !socket.active) socket.connect();
      return socket;
    }

    currentToken = token;
    socket.auth = { token };
    socket.disconnect();
    socket.connect();
    return socket;
  }

  currentToken = token;

  socket = io("http://localhost:5000", {
    auth: {
      token,
    },
    reconnection: true,
    reconnectionAttempts: 5,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 5000,
  });

  socket.on("connect", () => {
    // Socket.IO rooms are lost whenever the transport reconnects. Rejoin all
    // chats currently displayed by the client after every connection.
    joinedChats.forEach((chatId) => socket?.emit("join-chat", chatId));
  });

  socket.on("connect_error", (err) => {
    // A common cause here is an access token that expired while the socket
    // was disconnected. We don't try to refresh from inside the socket layer
    // (that's the Axios interceptor's job for HTTP) — the caller is
    // responsible for calling connectSocket again with a fresh token, e.g.
    // after a successful /auth/refresh.
    console.error("Socket connection error:", err.message);
  });

  return socket;
};

// Call this after the access token changes (login, or a successful refresh)
// to make sure the next/any reconnect uses the new token. If a socket is
// already connected, this reconnects it immediately with the new token so
// the socket never keeps using a stale/expired access token.
export const reconnectSocketWithToken = (token: string) => {
  return connectSocket(token);
};

export const getSocket = () => socket;

export const joinChat = (chatId: string) => {
  joinedChats.add(chatId);
  socket?.emit("join-chat", chatId);
};

export const leaveChat = (chatId: string) => {
  joinedChats.delete(chatId);
  socket?.emit("leave-chat", chatId);
};

export const disconnectSocket = () => {
  socket?.disconnect();
  socket = null;
  currentToken = null;
  joinedChats.clear();
};
