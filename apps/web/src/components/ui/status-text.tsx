import type { MessageStatus } from "@sms/shared";

const MAP: Record<MessageStatus, { label: string; dot: string; text: string }> = {
  QUEUED: { label: "Queued", dot: "bg-text-muted", text: "text-text-muted" },
  SENT: { label: "Sent", dot: "bg-text-muted", text: "text-text-muted" },
  DELIVERED: { label: "Delivered", dot: "bg-blue-strong", text: "text-blue-strong" },
  UNDELIVERED: { label: "Undelivered", dot: "bg-warning", text: "text-warning" },
  FAILED: { label: "Failed", dot: "bg-error", text: "text-error" },
  RECEIVED: { label: "Received", dot: "bg-electric-blue", text: "text-text-secondary" },
};

export function StatusText({ status, withDot = true }: { status: MessageStatus; withDot?: boolean }) {
  const s = MAP[status];
  return (
    <span className={`inline-flex items-center gap-1.5 text-[12px] ${s.text}`}>
      {withDot ? <span className={`size-1.5 rounded-full ${s.dot}`} /> : null}
      {s.label}
    </span>
  );
}
