import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

export interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  description?: string;
  action?: ReactNode;
}

export function EmptyState({ icon: Icon, title, description, action }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-6 py-16 text-center">
      <Icon size={28} strokeWidth={1.7} className="mb-1 text-text-muted" />
      <h3 className="text-[15px] font-semibold text-charcoal">{title}</h3>
      {description ? (
        <p className="max-w-sm text-[13px] leading-relaxed text-text-muted">{description}</p>
      ) : null}
      {action ? <div className="mt-3">{action}</div> : null}
    </div>
  );
}
