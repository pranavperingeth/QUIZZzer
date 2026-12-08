import type {
  Question,
  QuestionCreateInput,
  QuestionUpdateInput,
  QuizCreateInput,
  QuizDetail,
  QuizSummary,
  QuizUpdateInput,
} from "../types/quiz";

export class ApiError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

function formatErrorDetail(detail: unknown, fallback: string): string {
  if (typeof detail === "string" && detail.trim()) {
    return detail;
  }
  if (Array.isArray(detail) && detail.length > 0) {
    const first = detail[0];
    if (typeof first === "object" && first !== null && "msg" in first) {
      return String((first as { msg: unknown }).msg);
    }
  }
  return fallback;
}

export async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: {
      Accept: "application/json",
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...init?.headers,
    },
  });

  if (!response.ok) {
    let message = `Request failed with HTTP ${response.status}`;
    try {
      const data = (await response.json()) as { detail?: unknown };
      message = formatErrorDetail(data.detail, message);
    } catch {
      // Ignore non-JSON error payloads
    }
    throw new ApiError(response.status, message);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}

export function listQuizzes(signal?: AbortSignal): Promise<QuizSummary[]> {
  return requestJson<QuizSummary[]>("/api/quizzes", { signal });
}

export function getQuiz(quizId: string, signal?: AbortSignal): Promise<QuizDetail> {
  return requestJson<QuizDetail>(`/api/quizzes/${quizId}`, { signal });
}

export function createQuiz(payload: QuizCreateInput): Promise<QuizDetail> {
  return requestJson<QuizDetail>("/api/quizzes", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateQuiz(quizId: string, payload: QuizUpdateInput): Promise<QuizDetail> {
  return requestJson<QuizDetail>(`/api/quizzes/${quizId}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export function deleteQuiz(quizId: string): Promise<void> {
  return requestJson<void>(`/api/quizzes/${quizId}`, {
    method: "DELETE",
  });
}

export function createQuestion(quizId: string, payload: QuestionCreateInput): Promise<Question> {
  return requestJson<Question>(`/api/quizzes/${quizId}/questions`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateQuestion(
  quizId: string,
  questionId: string,
  payload: QuestionUpdateInput,
): Promise<Question> {
  return requestJson<Question>(`/api/quizzes/${quizId}/questions/${questionId}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export function deleteQuestion(quizId: string, questionId: string): Promise<void> {
  return requestJson<void>(`/api/quizzes/${quizId}/questions/${questionId}`, {
    method: "DELETE",
  });
}
