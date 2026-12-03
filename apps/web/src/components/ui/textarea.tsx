"use client";

import { forwardRef, type TextareaHTMLAttributes } from "react";

export type TextareaProps = TextareaHTMLAttributes<HTMLTextAreaElement>;

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(function Textarea(
  { className = "", rows = 3, ...props },
  ref,
) {
  return (
    <textarea
      ref={ref}
      rows={rows}
      className={`w-full rounded-bubble border border-border-1 bg-panel px-3 py-2 text-charcoal placeholder:text-text-muted disabled:cursor-not-allowed disabled:bg-cloud-grey ${className}`}
      {...props}
    />
  );
});
