"use client";

import { useEffect } from "react";

/** Client error tracking: window errors report to the API's error sink
 *  (which forwards to Sentry when SENTRY_DSN is set). */
export function ErrorReporter() {
  useEffect(() => {
    function report(message: string, stack?: string) {
      fetch("/api/v1/client-errors", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ message, stack, url: location.href, userAgent: navigator.userAgent }),
      }).catch(() => {});
    }
    function onError(e: ErrorEvent) {
      report(e.message, e.error?.stack);
    }
    function onRejection(e: PromiseRejectionEvent) {
      report(`Unhandled rejection: ${String(e.reason).slice(0, 300)}`, e.reason?.stack);
    }
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
    };
  }, []);
  return null;
}
