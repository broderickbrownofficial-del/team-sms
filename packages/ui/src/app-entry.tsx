"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useMotionPrefs } from "./motion";

const KEY = "entry-played";

/**
 * Plays once per sign-in: dark #090D14 screen, an electric-blue dot pulses in
 * the centre, then a circle reveal (clip-path) uncovers the app; the expanding
 * edge carries the brand gradient glow (#090D14 → #171F2B → #1687FF).
 */
export function AppEntryOverlay() {
  const { reduced } = useMotionPrefs();
  const osReduced = useReducedMotion() ?? false;
  const [show, setShow] = useState(false);

  useEffect(() => {
    if (reduced || osReduced) return;
    let played = false;
    try {
      played = window.localStorage.getItem(KEY) === "1";
    } catch {
      played = false;
    }
    if (played) return;
    setShow(true);
    try {
      window.localStorage.setItem(KEY, "1");
    } catch {
      /* ignore */
    }
    const t = setTimeout(() => setShow(false), 2100);
    return () => clearTimeout(t);
  }, [reduced, osReduced]);

  return (
    <AnimatePresence>
      {show ? (
        <motion.div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-deep-black"
          initial={{ clipPath: "circle(150% at 50% 50%)" }}
          animate={{ clipPath: "circle(0% at 50% 50%)" }}
          transition={{ delay: 1, duration: 0.9, ease: [0.4, 0, 0.2, 1] }}
          style={{ pointerEvents: "none" }}
          aria-hidden
        >
          {/* Pulsing dot + expanding gradient glow ring */}
          <motion.span
            className="absolute size-2 rounded-full bg-electric-blue"
            animate={{ scale: [1, 1.6, 1], opacity: [1, 0.7, 1] }}
            transition={{ duration: 1, repeat: 1, ease: "easeInOut" }}
          />
          <motion.span
            className="absolute size-2 rounded-full"
            style={{
              background:
                "radial-gradient(circle, rgba(22,135,255,0.9) 0%, rgba(23,31,43,0.35) 45%, transparent 70%)",
            }}
            initial={{ scale: 1, opacity: 0.9 }}
            animate={{ scale: 60, opacity: 0 }}
            transition={{ delay: 1, duration: 0.9, ease: [0.4, 0, 0.2, 1] }}
          />
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
