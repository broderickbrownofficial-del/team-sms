"use client";

import { useEffect, useRef } from "react";
import { X } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { IconButton } from "./icon-button";
import { useMotionPrefs } from "./motion";

export interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}

export function Modal({ open, onClose, title, children, footer }: ModalProps) {
  const { reduced } = useMotionPrefs();
  const osReduced = useReducedMotion() ?? false;
  const animate = !(reduced || osReduced);
  const panelRef = useRef<HTMLDivElement>(null);
  const restoreRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return;
    restoreRef.current = document.activeElement as HTMLElement | null;
    panelRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      restoreRef.current?.focus?.();
    };
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <motion.div
            className="absolute inset-0 bg-deep-black/30"
            onClick={onClose}
            aria-hidden
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: animate ? 0.15 : 0 }}
          />
          <motion.div
            role="dialog"
            aria-label={title}
            tabIndex={-1}
            ref={panelRef}
            initial={animate ? { opacity: 0, scale: 0.96, y: 6 } : false}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={animate ? { opacity: 0, scale: 0.96, y: 6 } : undefined}
            transition={{ duration: 0.2, ease: "easeOut" }}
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
          </motion.div>
        </div>
      ) : null}
    </AnimatePresence>
  );
}
