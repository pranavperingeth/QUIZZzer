export type RoomRole = "player" | "host";
export type RoomStatus = "lobby" | "question_active" | "question_results" | "game_over";
export type HostCommandType = "START_GAME" | "NEXT_QUESTION" | "END_GAME";
export type GameEndReason = "completed" | "ended_by_host";

export interface RoomCreated {
  room_code: string;
  host_token: string;
  quiz_id: string;
  quiz_title: string;
}

export interface RoomInfo {
  room_code: string;
  quiz_title: string;
  status: RoomStatus;
  player_count: number;
  host_connected: boolean;
}

export interface PlayerSummary {
  player_id: string;
  nickname: string;
  connected: boolean;
}

export interface You {
  player_id: string;
  nickname: string;
  role: RoomRole;
}

export interface PublicQuestion {
  question_index: number;
  total_questions: number;
  question_type: string;
  prompt: string;
  image_url: string | null;
  options: Array<{ id: number; text: string }>;
  duration_ms: number;
  started_at: number;
  ends_at: number;
  server_now: number;
}

export interface QuestionResults {
  question_index: number;
  correct_option_ids: number[];
  is_last_question: boolean;
}

export type ServerMessage =
  | {
      type: "ROOM_STATE_SYNC";
      payload: {
        room_code: string;
        quiz_title: string;
        status: RoomStatus;
        host_connected: boolean;
        you: You;
        players: PlayerSummary[];
        question_index: number;
        total_questions: number;
        current_question: PublicQuestion | null;
        last_results: QuestionResults | null;
        server_now: number;
      };
    }
  | {
      type: "PLAYER_JOINED";
      payload: {
        player: PlayerSummary;
        player_count: number;
      };
    }
  | {
      type: "PLAYER_LEFT";
      payload: {
        player_id: string;
        nickname: string;
        player_count: number;
      };
    }
  | {
      type: "HOST_STATUS";
      payload: {
        connected: boolean;
      };
    }
  | {
      type: "QUESTION_STARTED";
      payload: PublicQuestion;
    }
  | {
      type: "QUESTION_ENDED";
      payload: QuestionResults;
    }
  | {
      type: "GAME_ENDED";
      payload: {
        reason: GameEndReason;
      };
    }
  | {
      type: "ERROR";
      payload: {
        code: string;
        message: string;
      };
    }
  | {
      type: "PONG";
      payload: {
        client_ts: number | null;
        server_now: number;
      };
    };
