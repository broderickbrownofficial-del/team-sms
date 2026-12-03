"use client";

import { forwardRef, type ButtonHTMLAttributes } from "react";

export interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** Always set a title + aria-label; the button has no visible text. */
  label: string;
  active?: boolean;
}

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { label, active = false, className = "", type = "button", ...props },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      title={label}
      aria-label={label}
      className={`inline-flex size-8 items-center justify-center rounded-btn transition-colors ${
        active ? "bg-charcoal text-white" : "text-text-secondary hover:bg-border-2 hover:text-charcoal"
      } ${className}`}
      {...props}
    />
  );
});
