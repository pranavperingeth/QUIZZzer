import { useId, useState, type FormEvent } from "react";
import { ApiError } from "../api/quizzes";
import { getRoom } from "../api/rooms";

interface JoinRoomFormProps {
  onJoin: (params: { roomCode: string; nickname: string }) => void;
}

export function JoinRoomForm({ onJoin }: JoinRoomFormProps) {
  const headingId = useId();
  const codeId = useId();
  const nicknameId = useId();

  const [roomCode, setRoomCode] = useState("");
  const [nickname, setNickname] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isChecking, setIsChecking] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);

    const normalizedCode = roomCode.trim().toUpperCase();
    const trimmedNickname = nickname.trim();

    if (!/^[A-Za-z0-9]{6}$/.test(normalizedCode)) {
      setErrorMessage("Please enter a valid 6-character room code.");
      return;
    }

    if (!trimmedNickname) {
      setErrorMessage("Please enter a nickname.");
      return;
    }

    setIsChecking(true);
    try {
      const room = await getRoom(normalizedCode);
      if (room.status !== "lobby") {
        setErrorMessage("This game has already started.");
        return;
      }
      onJoin({ roomCode: normalizedCode, nickname: trimmedNickname });
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        setErrorMessage("Room not found. Check the code and try again.");
      } else {
        setErrorMessage(err instanceof Error ? err.message : "Unable to join room.");
      }
    } finally {
      setIsChecking(false);
    }
  }

  return (
    <div className="mx-auto max-w-md space-y-6">
      <div className="space-y-1">
        <h1 id={headingId} className="text-2xl font-bold tracking-tight sm:text-3xl">
          Join a Room
        </h1>
        <p className="text-sm" style={{ color: "var(--text-muted)" }}>
          Enter the 6-character code shared by your host and choose a display nickname.
        </p>
      </div>

      <form
        onSubmit={(e) => void handleSubmit(e)}
        aria-labelledby={headingId}
        className="space-y-5 rounded-2xl border p-6 shadow-xs"
        style={{
          backgroundColor: "var(--surface-card)",
          borderColor: "var(--surface-border)",
        }}
      >
        <div className="space-y-1.5">
          <label htmlFor={codeId} className="block text-sm font-medium">
            Room Code <span aria-hidden="true">*</span>
          </label>
          <input
            id={codeId}
            name="room_code"
            type="text"
            required
            maxLength={6}
            pattern="[A-Za-z0-9]{6}"
            autoComplete="off"
            autoCapitalize="characters"
            autoCorrect="off"
            spellCheck={false}
            value={roomCode}
            onChange={(e) => {
              setErrorMessage(null);
              setRoomCode(e.target.value.toUpperCase());
            }}
            placeholder="e.g., ABCD23"
            className="w-full rounded-xl border px-4 py-2.5 font-mono text-lg tracking-widest uppercase"
            style={{
              backgroundColor: "var(--surface-bg)",
              borderColor: "var(--surface-border)",
            }}
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor={nicknameId} className="block text-sm font-medium">
            Nickname <span aria-hidden="true">*</span>
          </label>
          <input
            id={nicknameId}
            name="nickname"
            type="text"
            required
            maxLength={20}
            autoComplete="nickname"
            value={nickname}
            onChange={(e) => {
              setErrorMessage(null);
              setNickname(e.target.value);
            }}
            placeholder="e.g., Alex"
            className="w-full rounded-xl border px-3.5 py-2.5 text-sm"
            style={{
              backgroundColor: "var(--surface-bg)",
              borderColor: "var(--surface-border)",
            }}
          />
        </div>

        <div aria-live="polite">
          {errorMessage && (
            <p className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs font-medium text-rose-500">
              {errorMessage}
            </p>
          )}
        </div>

        <button
          type="submit"
          disabled={isChecking}
          className="w-full cursor-pointer rounded-xl px-4 py-2.5 text-sm font-semibold text-white transition hover:opacity-90 disabled:opacity-50"
          style={{ backgroundColor: "var(--accent)" }}
        >
          {isChecking ? "Checking room..." : "Join Room"}
        </button>
      </form>
    </div>
  );
}
