import { requestJson } from "./quizzes";
import type { RoomCreated, RoomInfo } from "../types/room";

export function createRoom(quizId: string): Promise<RoomCreated> {
  return requestJson<RoomCreated>("/api/rooms", {
    method: "POST",
    body: JSON.stringify({ quiz_id: quizId }),
  });
}

export function getRoom(roomCode: string, signal?: AbortSignal): Promise<RoomInfo> {
  return requestJson<RoomInfo>(`/api/rooms/${encodeURIComponent(roomCode.trim().toUpperCase())}`, {
    signal,
  });
}
