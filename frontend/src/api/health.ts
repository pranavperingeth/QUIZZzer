export interface DependencyStatus {
  status: "up" | "down";
  error: string | null;
}

export interface HealthResponse {
  status: "ok" | "degraded";
  service: string;
  environment: string;
  dependencies: {
    postgres: DependencyStatus;
    redis: DependencyStatus;
  };
}

export async function fetchHealth(signal?: AbortSignal): Promise<HealthResponse> {
  const response = await fetch("/api/health", {
    headers: { Accept: "application/json" },
    signal,
  });

  if (!response.ok) {
    throw new Error(`Health check returned HTTP ${response.status}`);
  }

  return (await response.json()) as HealthResponse;
}
