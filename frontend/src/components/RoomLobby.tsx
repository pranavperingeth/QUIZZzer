import { useState } from "react";
import { useRoomSocket } from "../hooks/useRoomSocket";
import type { RoomRole } from "../types/room";
import { ConfirmDialog } from "./ConfirmDialog";
import { QuestionView } from "./QuestionView";

interface RoomLobbyProps {
  roomCode: string;
  nickname: string;
  role: RoomRole;
  hostToken?: string;
  onLeave: () => void;
}

export function RoomLobby({ roomCode, nickname, role, hostToken, onLeave }: RoomLobbyProps) {
  const { state, sendCommand, leave } = useRoomSocket({ roomCode, nickname, role, hostToken });
  const [confirmEndOpen, setConfirmEndOpen] = useState(false);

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

  const isInQuestionPhase =
    (state.status === "question_active" || state.status === "question_results") &&
    state.currentQuestion !== null;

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
            <p
              className="text-xs font-semibold uppercase tracking-wider"
              style={{ color: "var(--text-muted)" }}
            >
              {state.status === "lobby" ? "Share this code" : "Live Quiz Room"}
            </p>
            <h1 className="font-mono text-3xl font-extrabold tracking-[0.2em] sm:text-4xl">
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

            {role === "host" && state.status !== "game_over" && (
              <button
                type="button"
                onClick={() => setConfirmEndOpen(true)}
                className="cursor-pointer rounded-lg border border-rose-500/40 px-3 py-1 text-xs font-semibold text-rose-500 transition hover:bg-rose-500/10"
              >
                End Game
              </button>
            )}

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

        {role === "host" && state.status === "lobby" && (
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
                {state.players.length > 0
                  ? `${state.players.length} player(s) ready. Start when everyone has joined.`
                  : "Waiting for at least one player to join before starting."}
              </p>
            </div>
            <button
              type="button"
              disabled={state.players.length === 0 || state.connection !== "open"}
              onClick={() => sendCommand("START_GAME")}
              className="cursor-pointer rounded-xl px-4 py-2 text-sm font-semibold text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
              style={{ backgroundColor: "var(--accent)" }}
            >
              Start Game
            </button>
          </div>
        )}
      </section>

      {isInQuestionPhase && state.currentQuestion && (
        <>
          <QuestionView
            question={state.currentQuestion}
            results={state.status === "question_results" ? state.lastResults : null}
            clockOffsetMs={state.clockOffsetMs}
            role={role}
          />

          {role === "host" && state.status === "question_results" && state.lastResults && (
            <div
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4"
              style={{
                backgroundColor: "var(--surface-card)",
                borderColor: "var(--surface-border)",
              }}
            >
              <p className="text-sm font-medium" style={{ color: "var(--text-muted)" }}>
                {state.lastResults.is_last_question
                  ? "Final question complete."
                  : "Ready for the next question?"}
              </p>
              <button
                type="button"
                onClick={() => sendCommand("NEXT_QUESTION")}
                className="cursor-pointer rounded-xl px-4 py-2 text-sm font-semibold text-white transition hover:opacity-90"
                style={{ backgroundColor: "var(--accent)" }}
              >
                {state.lastResults.is_last_question ? "Finish Game" : "Next Question"}
              </button>
            </div>
          )}
        </>
      )}

      {state.status === "game_over" && (
        <section
          className="rounded-2xl border p-8 text-center shadow-xs space-y-3"
          style={{
            backgroundColor: "var(--surface-card)",
            borderColor: "var(--surface-border)",
          }}
        >
          <h2 className="text-2xl font-extrabold">Quiz complete!</h2>
          <p className="text-sm" style={{ color: "var(--text-muted)" }}>
            {state.gameEndReason === "ended_by_host"
              ? "The host ended this game session."
              : "All questions have been completed."}
          </p>
          <p className="text-xs" style={{ color: "var(--text-muted)" }}>
            Live leaderboard &amp; podium arrive in Milestone 6.
          </p>
          <div className="pt-2">
            <button
              type="button"
              onClick={handleLeaveClick}
              className="cursor-pointer rounded-xl px-4 py-2 text-sm font-semibold text-white transition hover:opacity-90"
              style={{ backgroundColor: "var(--accent)" }}
            >
              Leave Room
            </button>
          </div>
        </section>
      )}

      <section
        aria-label="Lobby participants"
        className="rounded-2xl border p-5 shadow-xs space-y-3"
        style={{
          backgroundColor: "var(--surface-card)",
          borderColor: "var(--surface-border)",
        }}
      >
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold">Players ({state.players.length})</h2>
          {state.you && (
            <span className="text-xs" style={{ color: "var(--text-muted)" }}>
              Signed in as <strong>{state.you.nickname}</strong> ({state.you.role})
            </span>
          )}
        </div>

        {state.players.length === 0 ? (
          <div
            className="rounded-xl border border-dashed p-5 text-center text-sm"
            style={{ borderColor: "var(--surface-border)", color: "var(--text-muted)" }}
          >
            Waiting for players to join with room code{" "}
            <code className="font-mono font-semibold">{roomCode.toUpperCase()}</code>...
          </div>
        ) : (
          <ul className="grid gap-2 sm:grid-cols-2">
            {state.players.map((player) => {
              const isYou = state.you?.player_id === player.player_id;
              return (
                <li
                  key={player.player_id}
                  className="flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-sm"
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
                    {state.status === "lobby" ? "Ready" : "Active"}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <ConfirmDialog
        open={confirmEndOpen}
        title="End this quiz early?"
        description="Ending the game will immediately stop the active question for all players."
        confirmLabel="End Game"
        cancelLabel="Cancel"
        onConfirm={() => {
          setConfirmEndOpen(false);
          sendCommand("END_GAME");
        }}
        onCancel={() => setConfirmEndOpen(false)}
      />
    </div>
  );
}
