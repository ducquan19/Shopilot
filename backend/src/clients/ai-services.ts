export interface AiServicesHealthClient {
  checkHealth(): Promise<boolean>;
}

export function createAiServicesClient(
  baseUrl: string,
  internalToken: string,
): AiServicesHealthClient {
  return {
    async checkHealth(): Promise<boolean> {
      try {
        const response = await fetch(new URL("/internal/health", baseUrl), {
          headers: { "X-Internal-Token": internalToken },
          signal: AbortSignal.timeout(2_000),
        });
        return response.ok;
      } catch {
        return false;
      }
    },
  };
}
