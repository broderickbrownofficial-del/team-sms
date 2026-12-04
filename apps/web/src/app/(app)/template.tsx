"use client";

import { motion, useReducedMotion } from "framer-motion";
import { useMotionPrefs } from "@sms/ui";

/** Page changes: content fades in from a light blur, 150–300 ms. */
export default function AppTemplate({ children }: { children: React.ReactNode }) {
  const { reduced } = useMotionPrefs();
  const osReduced = useReducedMotion() ?? false;
  const animate = !(reduced || osReduced);

  return (
    <motion.div
      initial={animate ? { opacity: 0, filter: "blur(6px)", y: 8 } : false}
      animate={{ opacity: 1, filter: "blur(0px)", y: 0 }}
      transition={{ duration: 0.25, ease: "easeOut" }}
    >
      {children}
    </motion.div>
  );
}
