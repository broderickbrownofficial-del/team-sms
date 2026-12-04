import type { ReactNode } from "react";

export function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="inline-flex min-w-5 items-center justify-center rounded-[4px] border border-border-1 bg-panel px-1 py-0.5 font-mono text-[11px] text-text-secondary">
      {children}
    </kbd>
  );
}
