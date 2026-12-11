import { useId } from "react";
import { useSyncedCountdown } from "../hooks/useSyncedCountdown";
import type { PublicQuestion, QuestionResults, RoomRole } from "../types/room";

interface QuestionViewProps {
  question: PublicQuestion;
  results: QuestionResults | null;
  clockOffsetMs: number;
  role: RoomRole;
}

export function QuestionView({ question, results, clockOffsetMs, role }: QuestionViewProps) {
  const progressId = useId();
  const isResultsPhase = results !== null;
  const remainingMs = useSyncedCountdown(isResultsPhase ? null : question.ends_at, clockOffsetMs);
  const remainingSeconds = isResultsPhase ? 0 : Math.ceil(remainingMs / 1000);
  const progressValue = isResultsPhase ? 0 : Math.min(question.duration_ms, remainingMs);

  return (
    <section
      aria-label={`Question ${question.question_index + 1} of ${question.total_questions}`}
      className="rounded-2xl border p-6 shadow-xs space-y-5"
      style={{
        backgroundColor: "var(--surface-card)",
        borderColor: "var(--surface-border)",
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-4">
        <span
          className="rounded-full border px-3 py-1 text-xs font-semibold"
          style={{
            borderColor: "var(--surface-border)",
            color: "var(--text-muted)",
          }}
        >
          Question {question.question_index + 1} of {question.total_questions}
        </span>

        <div className="flex items-center gap-3">
          {isResultsPhase ? (
            <span className="rounded-full border border-amber-500/30 bg-amber-500/15 px-3 py-1 text-sm font-bold text-amber-700 dark:text-amber-300">
              Time&apos;s up
            </span>
          ) : (
            <span className="font-mono text-2xl font-extrabold tabular-nums">
              {remainingSeconds}s
            </span>
          )}
        </div>
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-xs" style={{ color: "var(--text-muted)" }}>
          <label htmlFor={progressId}>
            {isResultsPhase ? "Round complete" : "Time remaining"}
          </label>
          <span>{Math.round(question.duration_ms / 1000)}s limit</span>
        </div>
        <progress
          id={progressId}
          max={question.duration_ms}
          value={progressValue}
          className="h-2.5 w-full overflow-hidden rounded-full"
        />
      </div>

      <div className="space-y-4">
        <h2 className="text-xl font-bold leading-snug sm:text-2xl">{question.prompt}</h2>

        {question.image_url && (
          <img
            src={question.image_url}
            alt=""
            className="max-h-72 rounded-xl border object-contain"
            style={{ borderColor: "var(--surface-border)" }}
          />
        )}
      </div>

      <ul className="grid gap-3 sm:grid-cols-2">
        {question.options.map((opt, idx) => {
          const isCorrect = results?.correct_option_ids.includes(opt.id) ?? false;
          const letter = String.fromCharCode(65 + idx);

          return (
            <li key={opt.id}>
              <button
                type="button"
                disabled
                className={`flex w-full items-center justify-between gap-3 rounded-xl border px-4 py-3.5 text-left text-sm transition ${
                  isResultsPhase && isCorrect
                    ? "border-emerald-500/60 bg-emerald-500/15 font-semibold"
                    : "opacity-80"
                }`}
                style={
                  isResultsPhase && isCorrect
                    ? undefined
                    : {
                        backgroundColor: "var(--surface-bg)",
                        borderColor: "var(--surface-border)",
                      }
                }
              >
                <span>
                  <span className="mr-2.5 font-mono text-xs font-bold opacity-70">{letter}.</span>
                  {opt.text}
                </span>
                {isResultsPhase && isCorrect && (
                  <span className="shrink-0 text-xs font-bold text-emerald-600 dark:text-emerald-400">
                    ✓ Correct
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>

      {!isResultsPhase && role === "player" && (
        <p className="text-xs" style={{ color: "var(--text-muted)" }}>
          Answering arrives in Milestone 5 — watch the synchronized countdown across connected tabs!
        </p>
      )}
    </section>
  );
}
