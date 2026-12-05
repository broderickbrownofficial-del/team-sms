"use client";

import { useEffect, useRef } from "react";
import { X } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { IconButton } from "./icon-button";
import { useMotionPrefs } from "./motion";

export interface DrawerProps {
  open: boolean;
  onClose: () => void;
  title: string;
  width?: number;
  children: React.ReactNode;
}

/** Opens from the right (Details drawer, per docs/DESIGN.md) with a soft spring. */
export function Drawer({ open, onClose, title, width = 360, children }: DrawerProps) {
  const { reduced } = useMotionPrefs();
  const osReduced = useReducedMotion() ?? false;
  const animate = !(reduced || osReduced);
  const panelRef = useRef<HTMLElement>(null);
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
        <div className="fixed inset-0 z-40">
          <motion.div
            className="absolute inset-0 bg-deep-black/30"
            onClick={onClose}
            aria-hidden
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: animate ? 0.15 : 0 }}
          />
          <motion.aside
            role="dialog"
            aria-label={title}
            tabIndex={-1}
            ref={panelRef}
            style={{ width }}
            className="absolute inset-y-0 right-0 flex flex-col border-l border-border-1 bg-panel"
            initial={animate ? { x: 60, opacity: 0 } : false}
            animate={{ x: 0, opacity: 1 }}
            exit={animate ? { x: 60, opacity: 0 } : undefined}
            transition={animate ? { type: "spring", stiffness: 320, damping: 32 } : { duration: 0 }}
          >
            <header className="flex h-12 shrink-0 items-center justify-between border-b border-border-1 px-4">
              <h2 className="text-[15px] font-semibold">{title}</h2>
              <IconButton label="Close drawer" onClick={onClose}>
                <X size={16} />
              </IconButton>
            </header>
            <div className="min-h-0 flex-1 overflow-y-auto p-4">{children}</div>
          </motion.aside>
        </div>
      ) : null}
    </AnimatePresence>
  );
}
