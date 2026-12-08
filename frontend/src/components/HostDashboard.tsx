import { useCallback, useEffect, useId, useState, type FormEvent } from "react";
import {
  createQuestion,
  createQuiz,
  deleteQuestion,
  deleteQuiz,
  getQuiz,
  listQuizzes,
  updateQuestion,
  updateQuiz,
} from "../api/quizzes";
import { createRoom } from "../api/rooms";
import type { Question, QuestionCreateInput, QuizDetail, QuizSummary } from "../types/quiz";
import { ConfirmDialog } from "./ConfirmDialog";
import { QuestionForm } from "./QuestionForm";

type PendingDelete =
  | { kind: "quiz"; quiz: QuizDetail }
  | { kind: "question"; question: Question };

interface HostDashboardProps {
  onLaunchRoom: (session: { roomCode: string; hostToken: string; hostName: string }) => void;
}

export function HostDashboard({ onLaunchRoom }: HostDashboardProps) {
  const newQuizHeadingId = useId();
  const editQuizHeadingId = useId();

  const [quizzes, setQuizzes] = useState<QuizSummary[]>([]);
  const [selectedQuiz, setSelectedQuiz] = useState<QuizDetail | null>(null);
  const [isLoadingList, setIsLoadingList] = useState(true);
  const [isLoadingDetail, setIsLoadingDetail] = useState(false);
  const [listError, setListError] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);

  // New Quiz form state
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newHostName, setNewHostName] = useState("");
  const [newDescription, setNewDescription] = useState("");
  const [createError, setCreateError] = useState<string | null>(null);
  const [isCreatingQuiz, setIsCreatingQuiz] = useState(false);

  // Edit selected quiz metadata state
  const [editTitle, setEditTitle] = useState("");
  const [editHostName, setEditHostName] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [metaError, setMetaError] = useState<string | null>(null);
  const [isSavingMeta, setIsSavingMeta] = useState(false);

  // Question editor state
  const [isAddingQuestion, setIsAddingQuestion] = useState(false);
  const [editingQuestionId, setEditingQuestionId] = useState<string | null>(null);

  // Delete confirmation dialog state
  const [pendingDelete, setPendingDelete] = useState<PendingDelete | null>(null);
  const [isLaunchingRoom, setIsLaunchingRoom] = useState(false);

  const syncMetadataInputs = useCallback((quiz: QuizDetail) => {
    setEditTitle(quiz.title);
    setEditHostName(quiz.host_name);
    setEditDescription(quiz.description);
    setMetaError(null);
  }, []);

  const loadQuizDetail = useCallback(
    async (quizId: string) => {
      setIsLoadingDetail(true);
      setIsAddingQuestion(false);
      setEditingQuestionId(null);
      try {
        const detail = await getQuiz(quizId);
        setSelectedQuiz(detail);
        syncMetadataInputs(detail);
      } catch (err) {
        setListError(err instanceof Error ? err.message : "Failed to load quiz details.");
      } finally {
        setIsLoadingDetail(false);
      }
    },
    [syncMetadataInputs],
  );

  const refreshQuizList = useCallback(
    async (preferredQuizId?: string) => {
      setIsLoadingList(true);
      setListError(null);
      try {
        const items = await listQuizzes();
        setQuizzes(items);

        const targetId = preferredQuizId ?? selectedQuiz?.id ?? items[0]?.id;
        if (targetId && items.some((q) => q.id === targetId)) {
          await loadQuizDetail(targetId);
        } else {
          setSelectedQuiz(null);
        }
      } catch (err) {
        setListError(
          err instanceof Error
            ? err.message
            : "Could not reach backend quiz API. Check PostgreSQL and migrations.",
        );
      } finally {
        setIsLoadingList(false);
      }
    },
    [loadQuizDetail, selectedQuiz?.id],
  );

  useEffect(() => {
    void refreshQuizList();
    // Initial mount load only
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleCreateQuiz(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCreateError(null);

    if (!newTitle.trim() || !newHostName.trim()) {
      setCreateError("Title and host name are required.");
      return;
    }

    setIsCreatingQuiz(true);
    try {
      const created = await createQuiz({
        title: newTitle.trim(),
        host_name: newHostName.trim(),
        description: newDescription.trim(),
      });
      setNewTitle("");
      setNewHostName("");
      setNewDescription("");
      setShowCreateForm(false);
      setActionMessage(`Created quiz "${created.title}".`);
      await refreshQuizList(created.id);
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : "Failed to create quiz.");
    } finally {
      setIsCreatingQuiz(false);
    }
  }

  async function handleSaveMetadata(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedQuiz) {
      return;
    }
    setMetaError(null);

    if (!editTitle.trim() || !editHostName.trim()) {
      setMetaError("Title and host name cannot be blank.");
      return;
    }

    setIsSavingMeta(true);
    try {
      const updated = await updateQuiz(selectedQuiz.id, {
        title: editTitle.trim(),
        host_name: editHostName.trim(),
        description: editDescription.trim(),
      });
      setSelectedQuiz(updated);
      syncMetadataInputs(updated);
      setActionMessage(`Saved changes to "${updated.title}".`);
      const items = await listQuizzes();
      setQuizzes(items);
    } catch (err) {
      setMetaError(err instanceof Error ? err.message : "Failed to update quiz.");
    } finally {
      setIsSavingMeta(false);
    }
  }

  async function handleAddQuestion(payload: QuestionCreateInput) {
    if (!selectedQuiz) {
      return;
    }
    await createQuestion(selectedQuiz.id, payload);
    setIsAddingQuestion(false);
    setActionMessage("Added new question.");
    await refreshQuizList(selectedQuiz.id);
  }

  async function handleEditQuestion(questionId: string, payload: QuestionCreateInput) {
    if (!selectedQuiz) {
      return;
    }
    await updateQuestion(selectedQuiz.id, questionId, payload);
    setEditingQuestionId(null);
    setActionMessage("Updated question.");
    await refreshQuizList(selectedQuiz.id);
  }

  async function handleConfirmDelete() {
    if (!pendingDelete) {
      return;
    }
    const target = pendingDelete;
    setPendingDelete(null);

    try {
      if (target.kind === "quiz") {
        await deleteQuiz(target.quiz.id);
        setActionMessage(`Deleted quiz "${target.quiz.title}".`);
        setSelectedQuiz(null);
        await refreshQuizList();
      } else if (selectedQuiz) {
        await deleteQuestion(selectedQuiz.id, target.question.id);
        setActionMessage("Deleted question.");
        await refreshQuizList(selectedQuiz.id);
      }
    } catch (err) {
      setListError(err instanceof Error ? err.message : "Delete failed.");
    }
  }

  async function handleLaunchRoom() {
    if (!selectedQuiz || selectedQuiz.questions.length === 0) {
      return;
    }
    setListError(null);
    setIsLaunchingRoom(true);
    try {
      const room = await createRoom(selectedQuiz.id);
      onLaunchRoom({
        roomCode: room.room_code,
        hostToken: room.host_token,
        hostName: selectedQuiz.host_name,
      });
    } catch (err) {
      setListError(err instanceof Error ? err.message : "Failed to launch live room.");
    } finally {
      setIsLaunchingRoom(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Host Dashboard</h1>
          <p className="mt-1 text-sm" style={{ color: "var(--text-muted)" }}>
            Create quizzes, author timed MCQ questions, and manage your question bank.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setShowCreateForm(true);
            setCreateError(null);
          }}
          className="cursor-pointer rounded-xl px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:opacity-90"
          style={{ backgroundColor: "var(--accent)" }}
        >
          + New Quiz
        </button>
      </div>

      <div aria-live="polite">
        {actionMessage && (
          <div className="flex items-center justify-between rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-sm text-emerald-700 dark:text-emerald-300">
            <span>{actionMessage}</span>
            <button
              type="button"
              onClick={() => setActionMessage(null)}
              className="cursor-pointer text-xs font-semibold underline"
            >
              Dismiss
            </button>
          </div>
        )}

        {listError && (
          <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 text-sm text-rose-600 dark:text-rose-300">
            <p className="font-semibold">Unable to load quizzes: {listError}</p>
            <p className="mt-1 text-xs opacity-90">
              Make sure Docker Desktop is running with{" "}
              <code className="font-mono">docker compose -f docker-compose.dev.yml up -d</code> and
              run <code className="font-mono">.venv/bin/alembic upgrade head</code> inside{" "}
              <code className="font-mono">backend/</code>.
            </p>
          </div>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-[320px_1fr] lg:items-start">
        {/* Sidebar: Quiz List */}
        <aside
          aria-label="Your quizzes"
          className="rounded-2xl border p-4 space-y-3"
          style={{
            backgroundColor: "var(--surface-card)",
            borderColor: "var(--surface-border)",
          }}
        >
          <div className="flex items-center justify-between px-1">
            <h2 className="text-sm font-semibold uppercase tracking-wider opacity-75">
              Quizzes ({quizzes.length})
            </h2>
            <button
              type="button"
              onClick={() => void refreshQuizList(selectedQuiz?.id)}
              className="cursor-pointer text-xs font-medium underline opacity-80 hover:opacity-100"
            >
              Refresh
            </button>
          </div>

          {isLoadingList ? (
            <p className="px-2 py-6 text-center text-sm" style={{ color: "var(--text-muted)" }}>
              Loading quizzes...
            </p>
          ) : quizzes.length === 0 ? (
            <div className="rounded-xl border border-dashed p-5 text-center space-y-2" style={{ borderColor: "var(--surface-border)" }}>
              <p className="text-sm font-medium">No quizzes yet</p>
              <p className="text-xs" style={{ color: "var(--text-muted)" }}>
                Create your first quiz to start adding timed questions.
              </p>
            </div>
          ) : (
            <ul className="space-y-2">
              {quizzes.map((quiz) => {
                const isSelected = !showCreateForm && selectedQuiz?.id === quiz.id;
                return (
                  <li key={quiz.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setShowCreateForm(false);
                        void loadQuizDetail(quiz.id);
                      }}
                      className="w-full cursor-pointer rounded-xl border p-3.5 text-left transition"
                      style={{
                        borderColor: isSelected ? "var(--accent)" : "var(--surface-border)",
                        backgroundColor: isSelected
                          ? "color-mix(in srgb, var(--accent) 10%, transparent)"
                          : "var(--surface-bg)",
                      }}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-semibold text-sm leading-snug">{quiz.title}</span>
                        <span
                          className="shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-medium"
                          style={{
                            borderColor: "var(--surface-border)",
                            color: "var(--text-muted)",
                          }}
                        >
                          {quiz.question_count} Q
                        </span>
                      </div>
                      <p className="mt-1 text-xs" style={{ color: "var(--text-muted)" }}>
                        Host: {quiz.host_name}
                      </p>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </aside>

        {/* Main Workspace */}
        <div className="space-y-6">
          {showCreateForm ? (
            <form
              onSubmit={(e) => void handleCreateQuiz(e)}
              aria-labelledby={newQuizHeadingId}
              className="rounded-2xl border p-6 space-y-4"
              style={{
                backgroundColor: "var(--surface-card)",
                borderColor: "var(--surface-border)",
              }}
            >
              <div className="flex items-center justify-between">
                <h2 id={newQuizHeadingId} className="text-lg font-semibold">
                  Create a New Quiz
                </h2>
                <button
                  type="button"
                  onClick={() => setShowCreateForm(false)}
                  className="cursor-pointer rounded-lg border px-3 py-1 text-xs font-medium"
                  style={{ borderColor: "var(--surface-border)" }}
                >
                  Cancel
                </button>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label htmlFor="new-quiz-title" className="block text-sm font-medium">
                    Quiz Title <span aria-hidden="true">*</span>
                  </label>
                  <input
                    id="new-quiz-title"
                    name="title"
                    type="text"
                    required
                    maxLength={200}
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    placeholder="e.g., Distributed Systems Trivia"
                    className="w-full rounded-xl border px-3.5 py-2 text-sm"
                    style={{
                      backgroundColor: "var(--surface-bg)",
                      borderColor: "var(--surface-border)",
                    }}
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="new-quiz-host" className="block text-sm font-medium">
                    Host Name <span aria-hidden="true">*</span>
                  </label>
                  <input
                    id="new-quiz-host"
                    name="host_name"
                    type="text"
                    required
                    maxLength={100}
                    value={newHostName}
                    onChange={(e) => setNewHostName(e.target.value)}
                    placeholder="e.g., Pranav"
                    className="w-full rounded-xl border px-3.5 py-2 text-sm"
                    style={{
                      backgroundColor: "var(--surface-bg)",
                      borderColor: "var(--surface-border)",
                    }}
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="new-quiz-desc" className="block text-sm font-medium">
                  Description
                </label>
                <textarea
                  id="new-quiz-desc"
                  name="description"
                  rows={2}
                  maxLength={1000}
                  value={newDescription}
                  onChange={(e) => setNewDescription(e.target.value)}
                  placeholder="Optional summary for players and co-hosts"
                  className="w-full rounded-xl border px-3.5 py-2 text-sm"
                  style={{
                    backgroundColor: "var(--surface-bg)",
                    borderColor: "var(--surface-border)",
                  }}
                />
              </div>

              {createError && (
                <p className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2 text-xs text-rose-500">
                  {createError}
                </p>
              )}

              <div className="flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setShowCreateForm(false)}
                  className="cursor-pointer rounded-xl border px-4 py-2 text-sm font-medium"
                  style={{ borderColor: "var(--surface-border)" }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isCreatingQuiz}
                  className="cursor-pointer rounded-xl px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
                  style={{ backgroundColor: "var(--accent)" }}
                >
                  {isCreatingQuiz ? "Creating..." : "Create Quiz"}
                </button>
              </div>
            </form>
          ) : isLoadingDetail ? (
            <div
              className="rounded-2xl border p-8 text-center text-sm"
              style={{
                backgroundColor: "var(--surface-card)",
                borderColor: "var(--surface-border)",
                color: "var(--text-muted)",
              }}
            >
              Loading quiz details...
            </div>
          ) : selectedQuiz ? (
            <>
              {/* Quiz Metadata Card */}
              <form
                onSubmit={(e) => void handleSaveMetadata(e)}
                aria-labelledby={editQuizHeadingId}
                className="rounded-2xl border p-6 space-y-4"
                style={{
                  backgroundColor: "var(--surface-card)",
                  borderColor: "var(--surface-border)",
                }}
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 id={editQuizHeadingId} className="text-lg font-semibold">
                    Quiz Settings
                  </h2>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleLaunchRoom()}
                      disabled={selectedQuiz.questions.length === 0 || isLaunchingRoom}
                      title={
                        selectedQuiz.questions.length === 0
                          ? "Add at least one question before launching a room"
                          : "Open a live quiz room"
                      }
                      className="cursor-pointer rounded-lg px-3.5 py-1.5 text-xs font-semibold text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                      style={{ backgroundColor: "var(--accent)" }}
                    >
                      {isLaunchingRoom ? "Launching..." : "Launch Room"}
                    </button>
                    {selectedQuiz.questions.length === 0 && (
                      <span className="text-xs" style={{ color: "var(--text-muted)" }}>
                        Add a question to launch
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => setPendingDelete({ kind: "quiz", quiz: selectedQuiz })}
                      className="cursor-pointer rounded-lg border border-rose-500/40 px-3 py-1 text-xs font-semibold text-rose-500 transition hover:bg-rose-500/10"
                    >
                      Delete Quiz
                    </button>
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <label htmlFor="edit-quiz-title" className="block text-sm font-medium">
                      Quiz Title <span aria-hidden="true">*</span>
                    </label>
                    <input
                      id="edit-quiz-title"
                      name="title"
                      type="text"
                      required
                      maxLength={200}
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                      className="w-full rounded-xl border px-3.5 py-2 text-sm"
                      style={{
                        backgroundColor: "var(--surface-bg)",
                        borderColor: "var(--surface-border)",
                      }}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="edit-quiz-host" className="block text-sm font-medium">
                      Host Name <span aria-hidden="true">*</span>
                    </label>
                    <input
                      id="edit-quiz-host"
                      name="host_name"
                      type="text"
                      required
                      maxLength={100}
                      value={editHostName}
                      onChange={(e) => setEditHostName(e.target.value)}
                      className="w-full rounded-xl border px-3.5 py-2 text-sm"
                      style={{
                        backgroundColor: "var(--surface-bg)",
                        borderColor: "var(--surface-border)",
                      }}
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="edit-quiz-desc" className="block text-sm font-medium">
                    Description
                  </label>
                  <textarea
                    id="edit-quiz-desc"
                    name="description"
                    rows={2}
                    maxLength={1000}
                    value={editDescription}
                    onChange={(e) => setEditDescription(e.target.value)}
                    className="w-full rounded-xl border px-3.5 py-2 text-sm"
                    style={{
                      backgroundColor: "var(--surface-bg)",
                      borderColor: "var(--surface-border)",
                    }}
                  />
                </div>

                {metaError && (
                  <p className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2 text-xs text-rose-500">
                    {metaError}
                  </p>
                )}

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={isSavingMeta}
                    className="cursor-pointer rounded-xl px-4 py-2 text-sm font-semibold text-white transition hover:opacity-90 disabled:opacity-50"
                    style={{ backgroundColor: "var(--accent)" }}
                  >
                    {isSavingMeta ? "Saving..." : "Save Quiz Details"}
                  </button>
                </div>
              </form>

              {/* Questions Card */}
              <section
                aria-label="Quiz questions"
                className="rounded-2xl border p-6 space-y-5"
                style={{
                  backgroundColor: "var(--surface-card)",
                  borderColor: "var(--surface-border)",
                }}
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-semibold">
                      Questions ({selectedQuiz.questions.length})
                    </h2>
                    <p className="text-xs" style={{ color: "var(--text-muted)" }}>
                      Displayed to all players in order during a live round.
                    </p>
                  </div>

                  {!isAddingQuestion && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingQuestionId(null);
                        setIsAddingQuestion(true);
                      }}
                      className="cursor-pointer rounded-xl px-3.5 py-2 text-sm font-semibold text-white transition hover:opacity-90"
                      style={{ backgroundColor: "var(--accent)" }}
                    >
                      + Add Question
                    </button>
                  )}
                </div>

                {isAddingQuestion && (
                  <QuestionForm
                    onSubmit={handleAddQuestion}
                    onCancel={() => setIsAddingQuestion(false)}
                  />
                )}

                {selectedQuiz.questions.length === 0 && !isAddingQuestion ? (
                  <div
                    className="rounded-xl border border-dashed p-8 text-center space-y-2"
                    style={{ borderColor: "var(--surface-border)" }}
                  >
                    <p className="text-sm font-semibold">No questions added yet</p>
                    <p className="text-xs" style={{ color: "var(--text-muted)" }}>
                      Click &ldquo;+ Add Question&rdquo; to author your first timed MCQ.
                    </p>
                  </div>
                ) : (
                  <ol className="space-y-4">
                    {selectedQuiz.questions.map((question, idx) =>
                      editingQuestionId === question.id ? (
                        <li key={question.id}>
                          <QuestionForm
                            initialQuestion={question}
                            onSubmit={(payload) => handleEditQuestion(question.id, payload)}
                            onCancel={() => setEditingQuestionId(null)}
                          />
                        </li>
                      ) : (
                        <li
                          key={question.id}
                          className="rounded-2xl border p-5 space-y-3"
                          style={{
                            backgroundColor: "var(--surface-bg)",
                            borderColor: "var(--surface-border)",
                          }}
                        >
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="space-y-1">
                              <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
                                <span
                                  className="rounded-md px-2 py-0.5 text-white"
                                  style={{ backgroundColor: "var(--accent)" }}
                                >
                                  #{idx + 1}
                                </span>
                                <span
                                  className="rounded-full border px-2.5 py-0.5"
                                  style={{
                                    borderColor: "var(--surface-border)",
                                    color: "var(--text-muted)",
                                  }}
                                >
                                  {question.time_limit_seconds}s timer
                                </span>
                                <span
                                  className="rounded-full border px-2.5 py-0.5"
                                  style={{
                                    borderColor: "var(--surface-border)",
                                    color: "var(--text-muted)",
                                  }}
                                >
                                  {question.base_points} pts
                                </span>
                              </div>
                              <p className="pt-1 text-base font-semibold">{question.prompt}</p>
                            </div>

                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  setIsAddingQuestion(false);
                                  setEditingQuestionId(question.id);
                                }}
                                className="cursor-pointer rounded-lg border px-3 py-1 text-xs font-medium transition hover:opacity-80"
                                style={{ borderColor: "var(--surface-border)" }}
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => setPendingDelete({ kind: "question", question })}
                                className="cursor-pointer rounded-lg border border-rose-500/40 px-3 py-1 text-xs font-medium text-rose-500 transition hover:bg-rose-500/10"
                              >
                                Delete
                              </button>
                            </div>
                          </div>

                          <ul className="grid gap-2 sm:grid-cols-2">
                            {question.options.map((opt, optIdx) => {
                              const isCorrect = question.correct_option_ids.includes(opt.id);
                              return (
                                <li
                                  key={opt.id}
                                  className={`flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2 text-sm ${
                                    isCorrect
                                      ? "border-emerald-500/50 bg-emerald-500/10 font-medium"
                                      : ""
                                  }`}
                                  style={
                                    isCorrect
                                      ? undefined
                                      : {
                                          backgroundColor: "var(--surface-card)",
                                          borderColor: "var(--surface-border)",
                                        }
                                  }
                                >
                                  <span>
                                    <span className="mr-2 font-mono text-xs opacity-70">
                                      {String.fromCharCode(65 + optIdx)}.
                                    </span>
                                    {opt.text}
                                  </span>
                                  {isCorrect && (
                                    <span className="shrink-0 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                                      ✓ Correct
                                    </span>
                                  )}
                                </li>
                              );
                            })}
                          </ul>
                        </li>
                      ),
                    )}
                  </ol>
                )}
              </section>
            </>
          ) : (
            <div
              className="rounded-2xl border p-10 text-center space-y-3"
              style={{
                backgroundColor: "var(--surface-card)",
                borderColor: "var(--surface-border)",
              }}
            >
              <h2 className="text-lg font-semibold">Select or Create a Quiz</h2>
              <p className="mx-auto max-w-md text-sm" style={{ color: "var(--text-muted)" }}>
                Pick a quiz from the left sidebar to inspect and edit its questions, or click{" "}
                <strong>+ New Quiz</strong> to build one from scratch.
              </p>
            </div>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={pendingDelete !== null}
        title={
          pendingDelete?.kind === "quiz"
            ? `Delete "${pendingDelete.quiz.title}"?`
            : "Delete this question?"
        }
        description={
          pendingDelete?.kind === "quiz"
            ? "This permanently deletes the quiz and all of its questions. This action cannot be undone."
            : "This permanently removes the question and re-numbers the remaining questions."
        }
        confirmLabel="Delete"
        cancelLabel="Cancel"
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setPendingDelete(null)}
      />
    </div>
  );
}
