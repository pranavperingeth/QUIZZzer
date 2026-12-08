export type RoomRole = "player" | "host";

export interface RoomCreated {
  room_code: string;
  host_token: string;
  quiz_id: string;
  quiz_title: string;
}

export interface RoomInfo {
  room_code: string;
  quiz_title: string;
  status: string;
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

export type ServerMessage =
  | {
      type: "ROOM_STATE_SYNC";
      payload: {
        room_code: string;
        quiz_title: string;
        status: string;
        host_connected: boolean;
        you: You;
        players: PlayerSummary[];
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
