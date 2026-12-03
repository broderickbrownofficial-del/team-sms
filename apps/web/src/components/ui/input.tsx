"use client";

import { forwardRef, type InputHTMLAttributes } from "react";

export type InputProps = InputHTMLAttributes<HTMLInputElement>;

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { className = "", ...props },
  ref,
) {
  return (
    <input
      ref={ref}
      className={`h-9 w-full rounded-btn border border-border-1 bg-panel px-3 text-charcoal placeholder:text-text-muted disabled:cursor-not-allowed disabled:bg-cloud-grey ${className}`}
      {...props}
    />
  );
});
