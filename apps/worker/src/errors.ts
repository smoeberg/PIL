export class HttpRequestError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = "HttpRequestError";
  }
}

export function isTemporaryFailure(error: unknown): boolean {
  if (error instanceof HttpRequestError) {
    return error.status === 429 || error.status >= 500;
  }
  if (error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError")) {
    return true;
  }
  return error instanceof TypeError;
}
