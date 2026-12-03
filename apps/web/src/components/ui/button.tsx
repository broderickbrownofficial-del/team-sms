"use client";

import { forwardRef, type ButtonHTMLAttributes } from "react";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: "sm" | "md";
}

const VARIANTS: Record<ButtonVariant, string> = {
  primary: "bg-blue-strong text-white hover:opacity-90",
  secondary: "bg-panel border border-border-1 text-charcoal hover:bg-cloud-grey",
  ghost: "text-text-secondary hover:bg-border-2",
  danger: "bg-error text-white hover:opacity-90",
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "secondary", size = "md", className = "", type = "button", ...props },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      className={`inline-flex items-center justify-center gap-1.5 rounded-btn font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
        size === "sm" ? "h-7 px-2.5 text-[13px]" : "h-9 px-3.5"
      } ${VARIANTS[variant]} ${className}`}
      {...props}
    />
  );
});
