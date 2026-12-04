"use client";

import { motion, useReducedMotion } from "framer-motion";
import { useMotionPrefs } from "@sms/ui";

/** Faint animated line pattern on the Cloud Grey background (motion reference). */
export function AuthBackdrop() {
  const { reduced } = useMotionPrefs();
  const osReduced = useReducedMotion() ?? false;
  const animate = !(reduced || osReduced);

  const lines = [0, 1, 2, 3, 4, 5, 6, 7];

  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      <svg className="absolute inset-0 h-full w-full" preserveAspectRatio="none" viewBox="0 0 1440 900">
        {lines.map((i) => (
          <motion.path
            key={i}
            d={`M -100 ${120 + i * 110} C 300 ${40 + i * 110}, 900 ${220 + i * 110}, 1540 ${100 + i * 110}`}
            fill="none"
            stroke={i % 3 === 0 ? "#1687ff" : "#171f2b"}
            strokeOpacity={i % 3 === 0 ? 0.08 : 0.06}
            strokeWidth={1.2}
            initial={animate ? { x: -60, y: 0 } : false}
            animate={animate ? { x: [0, 40, 0], y: [0, i % 2 === 0 ? 10 : -10, 0] } : undefined}
            transition={{ duration: 14 + i * 2, repeat: Infinity, ease: "easeInOut" }}
          />
        ))}
      </svg>
    </div>
  );
}
