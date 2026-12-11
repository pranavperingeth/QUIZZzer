import { useCallback, useEffect, useState } from "react";
import { fetchHealth, type HealthResponse } from "./api/health";
import { HostDashboard } from "./components/HostDashboard";
import { JoinRoomForm } from "./components/JoinRoomForm";
import { RoomLobby } from "./components/RoomLobby";
import type { RoomRole } from "./types/room";

type ActivePage = "overview" | "host" | "join" | "lobby";

interface LobbySession {
  roomCode: string;
  nickname: string;
  role: RoomRole;
  hostToken?: string;
}

type LoadState =
  | { kind: "loading" }
  | { kind: "ready"; data: HealthResponse }
  | { kind: "offline"; message: string };

function StatusPill({
  label,
  tone,
}: {
  label: string;
  tone: "ok" | "warn" | "down" | "neutral";
}) {
  const toneClasses: Record<typeof tone, string> = {
    ok: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30",
    warn: "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30",
    down: "bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30",
    neutral: "bg-slate-500/15 text-slate-600 dark:text-slate-300 border-slate-500/30",
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${toneClasses[tone]}`}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />
      {label}
    </span>
  );
}

export function App() {
  const [activePage, setActivePage] = useState<ActivePage>("overview");
  const [lobbySession, setLobbySession] = useState<LobbySession | null>(null);
  const [healthState, setHealthState] = useState<LoadState>({ kind: "loading" });
  const [isRefreshing, setIsRefreshing] = useState(false);

  const loadHealth = useCallback(async (signal?: AbortSignal) => {
    setIsRefreshing(true);
    try {
      const data = await fetchHealth(signal);
      setHealthState({ kind: "ready", data });
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return;
      }
      const message = err instanceof Error ? err.message : "Unable to reach backend API";
      setHealthState({ kind: "offline", message });
    } finally {
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void loadHealth(controller.signal);
    return () => controller.abort();
  }, [loadHealth]);

  const anyBackingDown =
    healthState.kind === "ready" &&
    (healthState.data.dependencies.postgres.status === "down" ||
      healthState.data.dependencies.redis.status === "down");

  return (
    <div className="min-h-screen flex flex-col">
      <header
        className="border-b px-6 py-4"
        style={{
          backgroundColor: "var(--surface-card)",
          borderColor: "var(--surface-border)",
        }}
      >
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div
              className="flex h-9 w-9 items-center justify-center rounded-xl text-sm font-bold text-white shadow-sm"
              style={{ backgroundColor: "var(--accent)" }}
              aria-hidden="true"
            >
              Q
            </div>
            <div>
              <span className="text-lg font-bold tracking-tight">QUIZZzer</span>
              <p className="text-xs" style={{ color: "var(--text-muted)" }}>
                Real-Time Multiplayer Quiz Platform
              </p>
            </div>
          </div>

          <nav aria-label="Primary" className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setActivePage("overview")}
              aria-current={activePage === "overview" ? "page" : undefined}
              className="cursor-pointer rounded-lg border px-3.5 py-1.5 text-sm font-medium transition"
              style={{
                borderColor: activePage === "overview" ? "var(--accent)" : "var(--surface-border)",
                backgroundColor: activePage === "overview" ? "var(--accent)" : "transparent",
                color: activePage === "overview" ? "#ffffff" : "var(--text-primary)",
              }}
            >
              Overview
            </button>
            <button
              type="button"
              onClick={() => setActivePage("host")}
              aria-current={activePage === "host" ? "page" : undefined}
              className="cursor-pointer rounded-lg border px-3.5 py-1.5 text-sm font-medium transition"
              style={{
                borderColor: activePage === "host" ? "var(--accent)" : "var(--surface-border)",
                backgroundColor: activePage === "host" ? "var(--accent)" : "transparent",
                color: activePage === "host" ? "#ffffff" : "var(--text-primary)",
              }}
            >
              Host Dashboard
            </button>
            <button
              type="button"
              onClick={() => setActivePage("join")}
              aria-current={activePage === "join" ? "page" : undefined}
              className="cursor-pointer rounded-lg border px-3.5 py-1.5 text-sm font-medium transition"
              style={{
                borderColor: activePage === "join" ? "var(--accent)" : "var(--surface-border)",
                backgroundColor: activePage === "join" ? "var(--accent)" : "transparent",
                color: activePage === "join" ? "#ffffff" : "var(--text-primary)",
              }}
            >
              Join Room
            </button>
          </nav>

          <span
            className="rounded-full border px-3 py-1 text-xs font-medium"
            style={{
              borderColor: "var(--surface-border)",
              color: "var(--text-muted)",
            }}
          >
            Milestone 4: Live Game Flow
          </span>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-10 space-y-8">
        {activePage === "host" ? (
          <HostDashboard
            onLaunchRoom={({ roomCode, hostToken, hostName }) => {
              setLobbySession({
                roomCode,
                nickname: hostName,
                role: "host",
                hostToken,
              });
              setActivePage("lobby");
            }}
          />
        ) : activePage === "join" ? (
          <JoinRoomForm
            onJoin={({ roomCode, nickname }) => {
              setLobbySession({ roomCode, nickname, role: "player" });
              setActivePage("lobby");
            }}
          />
        ) : activePage === "lobby" && lobbySession ? (
          <RoomLobby
            roomCode={lobbySession.roomCode}
            nickname={lobbySession.nickname}
            role={lobbySession.role}
            hostToken={lobbySession.hostToken}
            onLeave={() => {
              const previousRole = lobbySession.role;
              setLobbySession(null);
              setActivePage(previousRole === "host" ? "host" : "join");
            }}
          />
        ) : (
          <>
            <section className="space-y-3">
              <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">
                Host live quizzes with synchronized precision.
              </h1>
              <p className="max-w-2xl text-base leading-relaxed" style={{ color: "var(--text-muted)" }}>
                Built on FastAPI native WebSockets, React, PostgreSQL, and Redis. Every room runs on
                server-authoritative timers, time-weighted scoring, and resilient reconnection
                tokens.
              </p>
            </section>

            <section className="grid gap-4 sm:grid-cols-2" aria-label="Platform workflows">
              <article
                className="flex flex-col justify-between rounded-2xl border p-6 shadow-xs"
                style={{
                  backgroundColor: "var(--surface-card)",
                  borderColor: "var(--surface-border)",
                }}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-lg font-semibold">Host a Quiz</h2>
                    <StatusPill label="Ready" tone="ok" />
                  </div>
                  <p className="mt-2 text-sm leading-relaxed" style={{ color: "var(--text-muted)" }}>
                    Create quizzes, author timed MCQ questions, configure base points, and manage
                    your question bank in PostgreSQL.
                  </p>
                </div>
                <div className="mt-5">
                  <button
                    type="button"
                    onClick={() => setActivePage("host")}
                    className="cursor-pointer rounded-xl px-4 py-2 text-sm font-semibold text-white transition hover:opacity-90"
                    style={{ backgroundColor: "var(--accent)" }}
                  >
                    Open Host Dashboard
                  </button>
                </div>
              </article>

              <article
                className="flex flex-col justify-between rounded-2xl border p-6 shadow-xs"
                style={{
                  backgroundColor: "var(--surface-card)",
                  borderColor: "var(--surface-border)",
                }}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-lg font-semibold">Join a Room</h2>
                    <StatusPill label="Ready" tone="ok" />
                  </div>
                  <p className="mt-2 text-sm leading-relaxed" style={{ color: "var(--text-muted)" }}>
                    Enter a 6-character room code, connect via WebSockets, and watch the live
                    lobby roster update as participants arrive.
                  </p>
                </div>
                <div className="mt-5">
                  <button
                    type="button"
                    onClick={() => setActivePage("join")}
                    className="cursor-pointer rounded-xl px-4 py-2 text-sm font-semibold text-white transition hover:opacity-90"
                    style={{ backgroundColor: "var(--accent)" }}
                  >
                    Join a Room
                  </button>
                </div>
              </article>
            </section>

            <section
              aria-live="polite"
              className="rounded-2xl border p-6 shadow-xs"
              style={{
                backgroundColor: "var(--surface-card)",
                borderColor: "var(--surface-border)",
              }}
            >
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-lg font-semibold">System Health</h2>
                  <p className="text-sm" style={{ color: "var(--text-muted)" }}>
                    Live status from <code className="font-mono text-xs">/api/health</code> via Vite
                    proxy
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => void loadHealth()}
                  disabled={isRefreshing}
                  className="cursor-pointer rounded-lg border px-3.5 py-1.5 text-sm font-medium transition hover:opacity-85 disabled:opacity-50"
                  style={{ borderColor: "var(--surface-border)" }}
                >
                  {isRefreshing ? "Checking..." : "Refresh"}
                </button>
              </div>

              <div className="mt-5 grid gap-3 sm:grid-cols-3">
                <div
                  className="rounded-xl border p-4"
                  style={{ borderColor: "var(--surface-border)" }}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-medium">FastAPI Backend</span>
                    {healthState.kind === "loading" && <StatusPill label="Checking" tone="neutral" />}
                    {healthState.kind === "ready" && (
                      <StatusPill
                        label={healthState.data.status === "ok" ? "Up" : "Degraded"}
                        tone={healthState.data.status === "ok" ? "ok" : "warn"}
                      />
                    )}
                    {healthState.kind === "offline" && (
                      <StatusPill label="API Offline" tone="down" />
                    )}
                  </div>
                  <p className="mt-2 text-xs" style={{ color: "var(--text-muted)" }}>
                    {healthState.kind === "ready"
                      ? `${healthState.data.service} (${healthState.data.environment})`
                      : healthState.kind === "offline"
                        ? healthState.message
                        : "Connecting to backend..."}
                  </p>
                </div>

                <div
                  className="rounded-xl border p-4"
                  style={{ borderColor: "var(--surface-border)" }}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-medium">PostgreSQL</span>
                    {healthState.kind === "ready" ? (
                      <StatusPill
                        label={healthState.data.dependencies.postgres.status === "up" ? "Up" : "Down"}
                        tone={healthState.data.dependencies.postgres.status === "up" ? "ok" : "down"}
                      />
                    ) : (
                      <StatusPill label="Unknown" tone="neutral" />
                    )}
                  </div>
                  <p className="mt-2 truncate text-xs" style={{ color: "var(--text-muted)" }}>
                    {healthState.kind === "ready"
                      ? healthState.data.dependencies.postgres.error ?? "Port 5433 reachable"
                      : "Waiting for API response"}
                  </p>
                </div>

                <div
                  className="rounded-xl border p-4"
                  style={{ borderColor: "var(--surface-border)" }}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-medium">Redis</span>
                    {healthState.kind === "ready" ? (
                      <StatusPill
                        label={healthState.data.dependencies.redis.status === "up" ? "Up" : "Down"}
                        tone={healthState.data.dependencies.redis.status === "up" ? "ok" : "down"}
                      />
                    ) : (
                      <StatusPill label="Unknown" tone="neutral" />
                    )}
                  </div>
                  <p className="mt-2 truncate text-xs" style={{ color: "var(--text-muted)" }}>
                    {healthState.kind === "ready"
                      ? healthState.data.dependencies.redis.error ?? "Port 6379 reachable"
                      : "Waiting for API response"}
                  </p>
                </div>
              </div>

              {anyBackingDown && (
                <p className="mt-4 text-xs leading-relaxed" style={{ color: "var(--text-muted)" }}>
                  Start Docker Desktop and run{" "}
                  <code className="rounded bg-slate-500/15 px-1.5 py-0.5 font-mono">
                    docker compose -f docker-compose.dev.yml up -d
                  </code>{" "}
                  to bring PostgreSQL and Redis online.
                </p>
              )}
            </section>
          </>
        )}
      </main>

      <footer
        className="border-t px-6 py-4 text-center text-xs"
        style={{
          borderColor: "var(--surface-border)",
          color: "var(--text-muted)",
        }}
      >
        QUIZZzer — Milestone 4: Game State Machine &amp; Synchronized Countdown
      </footer>
    </div>
  );
}

export default App;
