"use client";

import { forwardRef } from "react";
import type { HTMLMotionProps } from "framer-motion";
import { motion, useReducedMotion } from "framer-motion";
import { useMotionPrefs } from "./motion";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";

export interface ButtonProps extends Omit<HTMLMotionProps<'button'>, 'ref' | 'children'> {
  children?: React.ReactNode;
  variant?: ButtonVariant;
  size?: "sm" | "md";
}

const VARIANTS: Record<ButtonVariant, string> = {
  primary: "bg-blue-strong text-white hover:opacity-90 overflow-hidden relative isolate",
  secondary: "bg-panel border border-border-1 text-charcoal hover:bg-cloud-grey",
  ghost: "text-text-secondary hover:bg-border-2",
  danger: "bg-error text-white hover:opacity-90",
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "secondary", size = "md", className = "", type = "button", children, ...props },
  ref,
) {
  const { reduced } = useMotionPrefs();
  const osReduced = useReducedMotion() ?? false;
  const animate = !(reduced || osReduced);

  return (
    <motion.button
      ref={ref}
      type={type}
      whileTap={animate ? { scale: 0.97 } : undefined}
      transition={{ duration: 0.15 }}
      className={`group relative isolate inline-flex items-center justify-center gap-1.5 overflow-hidden rounded-btn font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
        size === "sm" ? "h-7 px-2.5 text-[13px]" : "h-9 px-3.5"
      } ${VARIANTS[variant]} ${className}`}
      {...props}
    >
      {children}
      {variant === "primary" && animate ? (
        <span
          aria-hidden
          className="pointer-events-none absolute inset-0 -translate-x-full bg-[linear-gradient(110deg,transparent_20%,rgba(90,169,255,0.35)_45%,rgba(255,255,255,0.25)_50%,rgba(90,169,255,0.35)_55%,transparent_80%)] transition-transform duration-700 ease-out group-hover:translate-x-full"
        />
      ) : null}
    </motion.button>
  );
});
