"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useReducedMotion as useFramerReducedMotion } from "framer-motion";

const KEY = "reduce-animations";

interface MotionState {
  /** True when the OS prefers reduced motion OR the user turned the toggle on. */
  reduced: boolean;
  /** The Settings › Preferences toggle value. */
  toggle: boolean;
  setToggle: (on: boolean) => void;
}

const MotionContext = createContext<MotionState>({ reduced: false, toggle: false, setToggle: () => {} });

function safeGet(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSet(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    /* ignore */
  }
}

export function MotionProvider({ children }: { children: ReactNode }) {
  const osReduced = useFramerReducedMotion() ?? false;
  const [toggle, setToggleState] = useState(false);

  useEffect(() => {
    setToggleState(safeGet(KEY) === "1");
  }, []);

  const setToggle = (on: boolean) => {
    setToggleState(on);
    safeSet(KEY, on ? "1" : "0");
    window.dispatchEvent(new CustomEvent("reduce-animations-changed"));
  };

  // Follow toggles made in another tab/screen of the same app.
  useEffect(() => {
    const onChange = () => setToggleState(safeGet(KEY) === "1");
    window.addEventListener("reduce-animations-changed", onChange);
    return () => window.removeEventListener("reduce-animations-changed", onChange);
  }, []);

  const reduced = osReduced || toggle;
  return <MotionContext.Provider value={{ reduced, toggle, setToggle }}>{children}</MotionContext.Provider>;
}

export function useMotionPrefs(): MotionState {
  return useContext(MotionContext);
}

/** Standard durations so everything stays in the 150–400 ms band. */
export const D = {
  fast: 0.15,
  base: 0.25,
  slow: 0.4,
};


/** The static-site base path (pages mode); empty in normal builds. */
export function basePath(): string {
  return process.env.NEXT_PUBLIC_BASE_PATH ?? "";
}
