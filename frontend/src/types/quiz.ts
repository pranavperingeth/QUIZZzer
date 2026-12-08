export type QuestionType = "mcq" | "multi_select" | "true_false" | "image_mcq";

export interface QuestionOption {
  id: number;
  text: string;
}

export interface Question {
  id: string;
  quiz_id: string;
  order_index: number;
  question_type: QuestionType;
  prompt: string;
  image_url: string | null;
  options: QuestionOption[];
  correct_option_ids: number[];
  time_limit_seconds: number;
  base_points: number;
  created_at: string;
}

export interface QuizSummary {
  id: string;
  title: string;
  description: string;
  host_name: string;
  question_count: number;
  created_at: string;
  updated_at: string;
}

export interface QuizDetail {
  id: string;
  title: string;
  description: string;
  host_name: string;
  questions: Question[];
  created_at: string;
  updated_at: string;
}

export interface QuizCreateInput {
  title: string;
  description: string;
  host_name: string;
}

export interface QuizUpdateInput {
  title?: string;
  description?: string;
  host_name?: string;
}

export interface QuestionCreateInput {
  prompt: string;
  question_type?: QuestionType;
  image_url?: string | null;
  options: QuestionOption[];
  correct_option_ids: number[];
  time_limit_seconds: number;
  base_points: number;
}

export interface QuestionUpdateInput {
  prompt?: string;
  question_type?: QuestionType;
  image_url?: string | null;
  options?: QuestionOption[];
  correct_option_ids?: number[];
  time_limit_seconds?: number;
  base_points?: number;
}
