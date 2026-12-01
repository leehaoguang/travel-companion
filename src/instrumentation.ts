import * as Sentry from "@sentry/nextjs";

export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  const { registerOTel } = await import("@vercel/otel");
  const { registerTelemetry } = await import("ai");
  const { OpenTelemetry } = await import("@ai-sdk/otel");
  const { langfuseProcessor } = await import("@/lib/tracing");

  registerOTel({
    serviceName: "travel-companion",
    spanProcessors: langfuseProcessor ? [langfuseProcessor] : [],
  });
  registerTelemetry(new OpenTelemetry());

  if (process.env.NEXT_PUBLIC_SENTRY_DSN) {
    Sentry.init({
      dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
      tracesSampleRate: 0, // errors only; tracing goes to Langfuse
      enableOpenTelemetrySetup: false, // @vercel/otel owns the tracer provider
    });
  }
}

export const onRequestError = Sentry.captureRequestError;
