"use client";

import { useEffect, useRef, useState } from "react";
import { motion, useReducedMotion, useMotionValue, animate } from "framer-motion";
import { useMotionPrefs } from "@sms/ui";

/** Counts a number up from 0 (~800 ms); jumps straight when motion is off. */
export function CountUp({ value, duration = 0.8 }: { value: number; duration?: number }) {
  const { reduced } = useMotionPrefs();
  const osReduced = useReducedMotion() ?? false;
  const animateOn = !(reduced || osReduced);
  const mv = useMotionValue(0);
  const [display, setDisplay] = useState(0);
  const prev = useRef(0);

  useEffect(() => {
    if (!animateOn) {
      setDisplay(value);
      prev.current = value;
      return;
    }
    mv.set(prev.current);
    const controls = animate(mv, value, {
      duration,
      ease: "easeOut",
      onUpdate: (v) => setDisplay(Math.round(v)),
    });
    prev.current = value;
    return () => controls.stop();
  }, [value, animateOn, duration, mv]);

  return <span className="font-mono">{display.toLocaleString()}</span>;
}
