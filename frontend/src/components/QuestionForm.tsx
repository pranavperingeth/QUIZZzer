import { useId, useState, type FormEvent } from "react";
import type { Question, QuestionCreateInput, QuestionOption } from "../types/quiz";

interface QuestionFormProps {
  initialQuestion?: Question;
  onSubmit: (payload: QuestionCreateInput) => Promise<void>;
  onCancel: () => void;
}

const TIMER_PRESETS = [10, 20, 30, 45, 60];

function buildInitialOptions(initial?: Question): QuestionOption[] {
  if (initial && initial.options.length >= 2) {
    return initial.options.map((opt, idx) => ({ id: idx, text: opt.text }));
  }
  return [
    { id: 0, text: "" },
    { id: 1, text: "" },
    { id: 2, text: "" },
    { id: 3, text: "" },
  ];
}

function buildInitialCorrectId(initial?: Question): number {
  if (!initial || initial.correct_option_ids.length === 0) {
    return 0;
  }
  const idx = initial.options.findIndex((opt) => opt.id === initial.correct_option_ids[0]);
  return idx >= 0 ? idx : 0;
}

export function QuestionForm({ initialQuestion, onSubmit, onCancel }: QuestionFormProps) {
  const headingId = useId();
  const promptId = useId();
  const timerId = useId();
  const pointsId = useId();

  const [prompt, setPrompt] = useState(initialQuestion?.prompt ?? "");
  const [options, setOptions] = useState<QuestionOption[]>(() =>
    buildInitialOptions(initialQuestion),
  );
  const [correctOptionId, setCorrectOptionId] = useState<number>(() =>
    buildInitialCorrectId(initialQuestion),
  );
  const [timeLimitSeconds, setTimeLimitSeconds] = useState<number>(
    initialQuestion?.time_limit_seconds ?? 20,
  );
  const [basePoints, setBasePoints] = useState<number>(initialQuestion?.base_points ?? 1000);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  function handleOptionTextChange(optionId: number, text: string) {
    setErrorMessage(null);
    setOptions((prev) => prev.map((opt) => (opt.id === optionId ? { ...opt, text } : opt)));
  }

  function handleAddOption() {
    if (options.length >= 6) {
      return;
    }
    const nextId = options.reduce((maxId, opt) => Math.max(maxId, opt.id), -1) + 1;
    setOptions((prev) => [...prev, { id: nextId, text: "" }]);
  }

  function handleRemoveOption(optionId: number) {
    if (options.length <= 2) {
      return;
    }
    const filtered = options.filter((opt) => opt.id !== optionId);
    setOptions(filtered);
    if (correctOptionId === optionId && filtered.length > 0) {
      setCorrectOptionId(filtered[0].id);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);

    const trimmedPrompt = prompt.trim();
    if (!trimmedPrompt) {
      setErrorMessage("Please enter a question prompt.");
      return;
    }

    const cleanedOptions = options.map((opt, idx) => ({
      id: idx,
      text: opt.text.trim(),
      originalId: opt.id,
    }));

    if (cleanedOptions.some((opt) => !opt.text)) {
      setErrorMessage("Every answer option needs text.");
      return;
    }

    const matchedCorrect = cleanedOptions.find((opt) => opt.originalId === correctOptionId);
    if (!matchedCorrect) {
      setErrorMessage("Please select which option is the correct answer.");
      return;
    }

    if (timeLimitSeconds < 5 || timeLimitSeconds > 120) {
      setErrorMessage("Timer must be between 5 and 120 seconds.");
      return;
    }

    if (basePoints < 100 || basePoints > 5000) {
      setErrorMessage("Base points must be between 100 and 5000.");
      return;
    }

    setIsSubmitting(true);
    try {
      await onSubmit({
        prompt: trimmedPrompt,
        question_type: "mcq",
        options: cleanedOptions.map(({ id, text }) => ({ id, text })),
        correct_option_ids: [matchedCorrect.id],
        time_limit_seconds: timeLimitSeconds,
        base_points: basePoints,
      });
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Failed to save question.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <form
      onSubmit={(e) => void handleSubmit(e)}
      aria-labelledby={headingId}
      className="space-y-5 rounded-2xl border p-5"
      style={{
        backgroundColor: "var(--surface-bg)",
        borderColor: "var(--surface-border)",
      }}
    >
      <div className="flex items-center justify-between gap-2">
        <h3 id={headingId} className="text-base font-semibold">
          {initialQuestion ? "Edit Question" : "Add MCQ Question"}
        </h3>
        <button
          type="button"
          onClick={onCancel}
          className="cursor-pointer rounded-lg border px-3 py-1 text-xs font-medium transition hover:opacity-80"
          style={{ borderColor: "var(--surface-border)" }}
        >
          Cancel
        </button>
      </div>

      <div className="space-y-1.5">
        <label htmlFor={promptId} className="block text-sm font-medium">
          Question Prompt <span aria-hidden="true">*</span>
        </label>
        <textarea
          id={promptId}
          name="prompt"
          rows={3}
          required
          maxLength={1000}
          value={prompt}
          onChange={(e) => {
            setErrorMessage(null);
            setPrompt(e.target.value);
          }}
          placeholder="e.g., Which HTTP status code confirms a WebSocket upgrade handshake?"
          className="w-full rounded-xl border px-3.5 py-2.5 text-sm"
          style={{
            backgroundColor: "var(--surface-card)",
            borderColor: "var(--surface-border)",
          }}
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <label htmlFor={timerId} className="block text-sm font-medium">
            Countdown Timer (seconds)
          </label>
          <div className="flex flex-wrap gap-1.5">
            {TIMER_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setTimeLimitSeconds(preset)}
                className="cursor-pointer rounded-lg border px-2.5 py-1 text-xs font-medium transition"
                style={{
                  borderColor:
                    timeLimitSeconds === preset ? "var(--accent)" : "var(--surface-border)",
                  backgroundColor:
                    timeLimitSeconds === preset ? "var(--accent)" : "var(--surface-card)",
                  color: timeLimitSeconds === preset ? "#ffffff" : "var(--text-primary)",
                }}
              >
                {preset}s
              </button>
            ))}
          </div>
          <input
            id={timerId}
            name="time_limit_seconds"
            type="number"
            min={5}
            max={120}
            required
            value={timeLimitSeconds}
            onChange={(e) => setTimeLimitSeconds(Number(e.target.value) || 20)}
            className="w-full rounded-xl border px-3 py-2 text-sm"
            style={{
              backgroundColor: "var(--surface-card)",
              borderColor: "var(--surface-border)",
            }}
          />
        </div>

        <div className="space-y-2">
          <label htmlFor={pointsId} className="block text-sm font-medium">
            Base Points (100–5000)
          </label>
          <p className="text-xs" style={{ color: "var(--text-muted)" }}>
            Faster correct answers earn up to 100% of base points.
          </p>
          <input
            id={pointsId}
            name="base_points"
            type="number"
            min={100}
            max={5000}
            step={100}
            required
            value={basePoints}
            onChange={(e) => setBasePoints(Number(e.target.value) || 1000)}
            className="w-full rounded-xl border px-3 py-2 text-sm"
            style={{
              backgroundColor: "var(--surface-card)",
              borderColor: "var(--surface-border)",
            }}
          />
        </div>
      </div>

      <fieldset className="space-y-3">
        <legend className="text-sm font-medium">
          Answer Options (select the correct answer) <span aria-hidden="true">*</span>
        </legend>

        <div className="space-y-2.5">
          {options.map((option, index) => {
            const inputId = `${headingId}-opt-${option.id}`;
            const radioId = `${headingId}-correct-${option.id}`;
            const isCorrect = correctOptionId === option.id;

            return (
              <div
                key={option.id}
                className="flex flex-wrap items-center gap-2.5 rounded-xl border p-2.5"
                style={{
                  backgroundColor: "var(--surface-card)",
                  borderColor: isCorrect ? "var(--accent)" : "var(--surface-border)",
                }}
              >
                <div className="flex items-center gap-2">
                  <input
                    id={radioId}
                    type="radio"
                    name={`correct_option_${headingId}`}
                    checked={isCorrect}
                    onChange={() => {
                      setErrorMessage(null);
                      setCorrectOptionId(option.id);
                    }}
                    className="h-4 w-4 cursor-pointer"
                  />
                  <label htmlFor={radioId} className="cursor-pointer text-xs font-medium">
                    {isCorrect ? "Correct" : `Option ${String.fromCharCode(65 + index)}`}
                  </label>
                </div>

                <label htmlFor={inputId} className="sr-only">
                  Option {String.fromCharCode(65 + index)} text
                </label>
                <input
                  id={inputId}
                  name={`option_${index}`}
                  type="text"
                  required
                  maxLength={300}
                  value={option.text}
                  onChange={(e) => handleOptionTextChange(option.id, e.target.value)}
                  placeholder={`Option ${String.fromCharCode(65 + index)}`}
                  className="min-w-44 flex-1 rounded-lg border px-3 py-1.5 text-sm"
                  style={{
                    backgroundColor: "var(--surface-bg)",
                    borderColor: "var(--surface-border)",
                  }}
                />

                {options.length > 2 && (
                  <button
                    type="button"
                    onClick={() => handleRemoveOption(option.id)}
                    className="cursor-pointer rounded-lg border px-2.5 py-1 text-xs font-medium text-rose-500 transition hover:bg-rose-500/10"
                    style={{ borderColor: "var(--surface-border)" }}
                  >
                    Remove
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {options.length < 6 && (
          <button
            type="button"
            onClick={handleAddOption}
            className="cursor-pointer rounded-lg border px-3 py-1.5 text-xs font-medium transition hover:opacity-80"
            style={{ borderColor: "var(--surface-border)" }}
          >
            + Add Option ({options.length}/6)
          </button>
        )}
      </fieldset>

      <div aria-live="polite">
        {errorMessage && (
          <p className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs font-medium text-rose-500">
            {errorMessage}
          </p>
        )}
      </div>

      <div className="flex items-center justify-end gap-3 pt-1">
        <button
          type="button"
          onClick={onCancel}
          className="cursor-pointer rounded-xl border px-4 py-2 text-sm font-medium transition hover:opacity-80"
          style={{ borderColor: "var(--surface-border)" }}
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={isSubmitting}
          className="cursor-pointer rounded-xl px-4 py-2 text-sm font-semibold text-white transition hover:opacity-90 disabled:opacity-50"
          style={{ backgroundColor: "var(--accent)" }}
        >
          {isSubmitting ? "Saving..." : initialQuestion ? "Save Question" : "Add Question"}
        </button>
      </div>
    </form>
  );
}
