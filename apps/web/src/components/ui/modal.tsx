"use client";

import { X } from "lucide-react";
import { IconButton } from "./icon-button";

export interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}

export function Modal({ open, onClose, title, children, footer }: ModalProps) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-deep-black/30" onClick={onClose} aria-hidden />
      <div
        role="dialog"
        aria-label={title}
        className="relative flex max-h-[80vh] w-full max-w-md flex-col rounded-xl bg-panel"
      >
        <header className="flex h-12 shrink-0 items-center justify-between border-b border-border-1 px-4">
          <h2 className="text-[15px] font-semibold">{title}</h2>
          <IconButton label="Close dialog" onClick={onClose}>
            <X size={16} />
          </IconButton>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto p-4">{children}</div>
        {footer ? (
          <footer className="flex shrink-0 items-center justify-end gap-2 border-t border-border-1 px-4 py-3">
            {footer}
          </footer>
        ) : null}
      </div>
    </div>
  );
}
