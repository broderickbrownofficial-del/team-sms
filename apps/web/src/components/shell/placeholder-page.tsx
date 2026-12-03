import { EmptyState } from "@/components/ui/empty-state";
import type { LucideIcon } from "lucide-react";

export function PlaceholderPage({
  icon,
  title,
  description,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
}) {
  return (
    <section className="rounded-bubble border border-border-1 bg-panel">
      <header className="flex h-12 items-center border-b border-border-1 px-4">
        <h1 className="text-[15px] font-semibold">{title}</h1>
      </header>
      <EmptyState icon={icon} title={`${title} — coming in a later prompt`} description={description} />
    </section>
  );
}
