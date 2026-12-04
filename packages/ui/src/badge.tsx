import type { ReactNode } from "react";

export type BadgeVariant = "neutral" | "blue" | "warning" | "error" | "dark";

const VARIANTS: Record<BadgeVariant, string> = {
  neutral: "bg-border-2 text-text-secondary",
  blue: "bg-selected-row text-blue-strong",
  warning: "bg-warning/10 text-warning",
  error: "bg-error/10 text-error",
  dark: "bg-charcoal text-white",
};

export function Badge({
  variant = "neutral",
  mono = false,
  children,
}: {
  variant?: BadgeVariant;
  mono?: boolean;
  children: ReactNode;
}) {
  return (
    <span
      className={`inline-flex items-center rounded-btn px-1.5 py-0.5 text-[11px] font-medium leading-4 ${
        mono ? "font-mono" : ""
      } ${VARIANTS[variant]}`}
    >
      {children}
    </span>
  );
}
