import type { ButtonHTMLAttributes } from "react";
type ButtonVariant = "primary" | "secondary" | "quiet";
export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant };
export function Button({ variant = "primary", className = "", ...props }: ButtonProps) {
  return <button className={`pil-ds-button pil-ds-button-${variant} ${className}`.trim()} {...props} />;
}
