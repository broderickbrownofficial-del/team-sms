export const QUEUES = {
  outbound: "outbound-messages",
  bulk: "bulk-jobs",
  email: "email",
  maintenance: "maintenance",
} as const;

export interface OutboundJobData {
  messageId: string;
  idempotencyKey: string;
}

export interface BulkJobData {
  jobId: string;
}

export interface EmailJobData {
  to: string;
  subject: string;
  body: string;
}
