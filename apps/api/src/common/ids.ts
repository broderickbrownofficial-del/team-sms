/** Short unique ids for our own records (provider ids come from providers). */
export function cryptoRandomId(): string {
  return crypto.randomUUID().replace(/-/g, "").slice(0, 20);
}

import crypto from "node:crypto";
