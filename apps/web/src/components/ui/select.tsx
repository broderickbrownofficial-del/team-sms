"use client";

import { forwardRef, type SelectHTMLAttributes } from "react";

export type SelectProps = SelectHTMLAttributes<HTMLSelectElement>;

export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(
  { className = "", children, ...props },
  ref,
) {
  return (
    <select
      ref={ref}
      className={`h-9 w-full appearance-none rounded-btn border border-border-1 bg-panel px-3 text-charcoal disabled:cursor-not-allowed disabled:bg-cloud-grey ${className}`}
      {...props}
    >
      {children}
    </select>
  );
});
