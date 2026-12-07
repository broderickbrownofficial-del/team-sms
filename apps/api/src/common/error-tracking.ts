import * as Sentry from "@sentry/node";

/** Error tracking is OFF until SENTRY_DSN is set (docs/DEPLOY.md). */
export function initErrorTracking(): void {
  if (!process.env.SENTRY_DSN) return;
  Sentry.init({
    dsn: process.env.SENTRY_DSN,
    environment: process.env.NODE_ENV ?? "development",
    release: process.env.RELEASE ?? undefined,
    tracesSampleRate: 0.1,
  });
}

export function captureError(error: unknown, context?: Record<string, unknown>): void {
  if (!process.env.SENTRY_DSN) return;
  Sentry.captureException(error, { extra: context });
}
