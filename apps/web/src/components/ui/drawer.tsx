"use client";

import { X } from "lucide-react";
import { IconButton } from "./icon-button";

export interface DrawerProps {
  open: boolean;
  onClose: () => void;
  title: string;
  width?: number;
  children: React.ReactNode;
}

/** Opens from the right (Details drawer, per docs/DESIGN.md). */
export function Drawer({ open, onClose, title, width = 360, children }: DrawerProps) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-40">
      <div className="absolute inset-0 bg-deep-black/30" onClick={onClose} aria-hidden />
      <aside
        role="dialog"
        aria-label={title}
        style={{ width }}
        className="absolute inset-y-0 right-0 flex flex-col border-l border-border-1 bg-panel"
      >
        <header className="flex h-12 shrink-0 items-center justify-between border-b border-border-1 px-4">
          <h2 className="text-[15px] font-semibold">{title}</h2>
          <IconButton label="Close drawer" onClick={onClose}>
            <X size={16} />
          </IconButton>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto p-4">{children}</div>
      </aside>
    </div>
  );
}
