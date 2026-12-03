import { CircleHelp, Search } from "lucide-react";
import { Input } from "@/components/ui/input";

export function TopBar() {
  return (
    <header className="flex h-12 items-center gap-4 border-b border-border-1 bg-panel px-5">
      <span className="text-[14px] font-semibold whitespace-nowrap">Team SMS</span>
      <div className="relative w-full max-w-md">
        <Search size={14} className="absolute top-2.5 left-3 text-text-muted" />
        <Input placeholder="Search name, number or username…" className="pl-8" aria-label="Global search" />
      </div>
      <span className="ml-auto inline-flex items-center gap-1.5 text-[13px] text-text-secondary">
        <CircleHelp size={16} strokeWidth={1.7} />
        Help
      </span>
    </header>
  );
}
