import { useRoomSocket } from "../hooks/useRoomSocket";
import type { RoomRole } from "../types/room";

interface RoomLobbyProps {
  roomCode: string;
  nickname: string;
  role: RoomRole;
  hostToken?: string;
  onLeave: () => void;
}

export function RoomLobby({ roomCode, nickname, role, hostToken, onLeave }: RoomLobbyProps) {
  const { state, leave } = useRoomSocket({ roomCode, nickname, role, hostToken });

  function handleLeaveClick() {
    leave();
    onLeave();
  }

  const connectionLabel =
    state.connection === "open"
      ? "Connected"
      : state.connection === "connecting"
        ? "Connecting..."
        : "Disconnected";

  const connectionTone =
    state.connection === "open"
      ? "border-emerald-500/30 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
      : state.connection === "connecting"
        ? "border-amber-500/30 bg-amber-500/15 text-amber-700 dark:text-amber-300"
        : "border-rose-500/30 bg-rose-500/15 text-rose-600 dark:text-rose-400";

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <section
        className="rounded-2xl border p-6 shadow-xs space-y-5"
        style={{
          backgroundColor: "var(--surface-card)",
          borderColor: "var(--surface-border)",
        }}
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-semibold uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>
              Share this code
            </p>
            <h1 className="font-mono text-4xl font-extrabold tracking-[0.22em]">
              {roomCode.toUpperCase()}
            </h1>
            <p className="text-sm font-medium" style={{ color: "var(--text-muted)" }}>
              {state.quizTitle || "Connecting to quiz room..."}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${connectionTone}`}
            >
              <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />
              {connectionLabel}
            </span>

            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${
                state.hostConnected
                  ? "border-emerald-500/30 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                  : "border-slate-500/30 bg-slate-500/15 text-slate-600 dark:text-slate-300"
              }`}
            >
              Host: {state.hostConnected ? "Online" : "Offline"}
            </span>

            <button
              type="button"
              onClick={handleLeaveClick}
              className="cursor-pointer rounded-lg border px-3 py-1 text-xs font-semibold transition hover:opacity-80"
              style={{ borderColor: "var(--surface-border)" }}
            >
              Leave Room
            </button>
          </div>
        </div>

        <div aria-live="polite">
          {state.error && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-500">
              <span className="font-semibold">{state.error.code}:</span> {state.error.message}
              {state.closeCode ? ` (code ${state.closeCode})` : ""}
            </div>
          )}
        </div>

        {role === "host" && (
          <div
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4"
            style={{
              backgroundColor: "var(--surface-bg)",
              borderColor: "var(--surface-border)",
            }}
          >
            <div>
              <p className="text-sm font-semibold">Host Controls</p>
              <p className="text-xs" style={{ color: "var(--text-muted)" }}>
                Start Game &amp; synchronized question countdown arrive in Milestone 4.
              </p>
            </div>
            <button
              type="button"
              disabled
              className="rounded-xl px-4 py-2 text-sm font-semibold text-white opacity-50 cursor-not-allowed"
              style={{ backgroundColor: "var(--accent)" }}
            >
              Start Game (Arrives in Milestone 4)
            </button>
          </div>
        )}
      </section>

      <section
        aria-label="Lobby participants"
        className="rounded-2xl border p-6 shadow-xs space-y-4"
        style={{
          backgroundColor: "var(--surface-card)",
          borderColor: "var(--surface-border)",
        }}
      >
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">Players in Lobby ({state.players.length})</h2>
          {state.you && (
            <span className="text-xs" style={{ color: "var(--text-muted)" }}>
              Signed in as <strong>{state.you.nickname}</strong> ({state.you.role})
            </span>
          )}
        </div>

        {state.players.length === 0 ? (
          <div
            className="rounded-xl border border-dashed p-6 text-center text-sm"
            style={{ borderColor: "var(--surface-border)", color: "var(--text-muted)" }}
          >
            Waiting for players to join with room code{" "}
            <code className="font-mono font-semibold">{roomCode.toUpperCase()}</code>...
          </div>
        ) : (
          <ul className="grid gap-2.5 sm:grid-cols-2">
            {state.players.map((player) => {
              const isYou = state.you?.player_id === player.player_id;
              return (
                <li
                  key={player.player_id}
                  className="flex items-center justify-between rounded-xl border px-4 py-3 text-sm"
                  style={{
                    backgroundColor: "var(--surface-bg)",
                    borderColor: isYou ? "var(--accent)" : "var(--surface-border)",
                  }}
                >
                  <span className="font-medium">
                    {player.nickname}
                    {isYou && (
                      <span className="ml-2 text-xs font-semibold" style={{ color: "var(--accent)" }}>
                        (you)
                      </span>
                    )}
                  </span>
                  <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                    Ready
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
