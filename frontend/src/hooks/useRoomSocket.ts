import { useCallback, useEffect, useReducer, useRef } from "react";
import type { PlayerSummary, RoomRole, ServerMessage, You } from "../types/room";

export interface RoomSocketState {
  connection: "connecting" | "open" | "closed";
  quizTitle: string;
  you: You | null;
  players: PlayerSummary[];
  hostConnected: boolean;
  error: { code: string; message: string } | null;
  closeCode: number | null;
}

type Action =
  | { type: "RESET" }
  | { type: "SOCKET_OPEN" }
  | { type: "SOCKET_CLOSED"; closeCode: number }
  | { type: "SERVER_MESSAGE"; message: ServerMessage }
  | { type: "PARSE_ERROR" };

const INITIAL_STATE: RoomSocketState = {
  connection: "connecting",
  quizTitle: "",
  you: null,
  players: [],
  hostConnected: false,
  error: null,
  closeCode: null,
};

function reducer(state: RoomSocketState, action: Action): RoomSocketState {
  switch (action.type) {
    case "RESET":
      return INITIAL_STATE;
    case "SOCKET_OPEN":
      return { ...state, connection: "open", error: null, closeCode: null };
    case "SOCKET_CLOSED":
      return { ...state, connection: "closed", closeCode: action.closeCode };
    case "PARSE_ERROR":
      return {
        ...state,
        error: { code: "INVALID_SERVER_MESSAGE", message: "Received unreadable server message." },
      };
    case "SERVER_MESSAGE": {
      const msg = action.message;
      switch (msg.type) {
        case "ROOM_STATE_SYNC":
          return {
            ...state,
            connection: "open",
            quizTitle: msg.payload.quiz_title,
            you: msg.payload.you,
            players: msg.payload.players,
            hostConnected: msg.payload.host_connected,
            error: null,
          };
        case "PLAYER_JOINED": {
          const exists = state.players.some((p) => p.player_id === msg.payload.player.player_id);
          return {
            ...state,
            players: exists ? state.players : [...state.players, msg.payload.player],
          };
        }
        case "PLAYER_LEFT":
          return {
            ...state,
            players: state.players.filter((p) => p.player_id !== msg.payload.player_id),
          };
        case "HOST_STATUS":
          return { ...state, hostConnected: msg.payload.connected };
        case "ERROR":
          return { ...state, error: msg.payload };
        case "PONG":
          return state;
      }
    }
  }
}

interface UseRoomSocketOptions {
  roomCode: string;
  nickname: string;
  role: RoomRole;
  hostToken?: string;
}

export function useRoomSocket({ roomCode, nickname, role, hostToken }: UseRoomSocketOptions) {
  const [state, dispatch] = useReducer(reducer, INITIAL_STATE);
  const socketRef = useRef<WebSocket | null>(null);

  useEffect(() => {
    let cancelled = false;
    dispatch({ type: "RESET" });

    const protocol = window.location.protocol === "https:" ? "wss" : "ws";
    const url = `${protocol}://${window.location.host}/ws/rooms/${encodeURIComponent(roomCode.toUpperCase())}`;
    const socket = new WebSocket(url);
    socketRef.current = socket;

    socket.onopen = () => {
      if (cancelled) {
        socket.close(1000);
        return;
      }
      dispatch({ type: "SOCKET_OPEN" });
      socket.send(
        JSON.stringify({
          type: "JOIN_ROOM",
          payload: {
            nickname,
            role,
            ...(hostToken ? { host_token: hostToken } : {}),
          },
        }),
      );
    };

    socket.onmessage = (event) => {
      if (cancelled) {
        return;
      }
      try {
        const message = JSON.parse(String(event.data)) as ServerMessage;
        dispatch({ type: "SERVER_MESSAGE", message });
      } catch {
        dispatch({ type: "PARSE_ERROR" });
      }
    };

    socket.onclose = (event) => {
      if (cancelled) {
        return;
      }
      dispatch({ type: "SOCKET_CLOSED", closeCode: event.code });
    };

    return () => {
      cancelled = true;
      socketRef.current = null;
      if (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING) {
        socket.close(1000);
      }
    };
  }, [roomCode, nickname, role, hostToken]);

  const leave = useCallback(() => {
    const socket = socketRef.current;
    if (
      socket &&
      (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING)
    ) {
      socket.close(1000);
    }
  }, []);

  return { state, leave };
}
