"use client";

import { forwardRef, useId, type InputHTMLAttributes, type ReactNode } from "react";

export interface CheckboxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "type"> {
  label?: ReactNode;
}

export const Checkbox = forwardRef<HTMLInputElement, CheckboxProps>(function Checkbox(
  { label, className = "", ...props },
  ref,
) {
  const id = useId();
  const box = (
    <input
      ref={ref}
      id={id}
      type="checkbox"
      className={`size-4 shrink-0 cursor-pointer rounded-[4px] border border-border-2 accent-blue-strong ${className}`}
      {...props}
    />
  );
  if (!label) return box;
  return (
    <label htmlFor={id} className="inline-flex cursor-pointer items-center gap-2 select-none">
      {box}
      <span className="text-charcoal">{label}</span>
    </label>
  );
});
