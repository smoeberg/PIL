import type { HTMLAttributes } from "react";
export type BadgeTone = "success" | "warning" | "danger" | "neutral";
export function Badge({ tone = "neutral", className = "", ...props }: HTMLAttributes<HTMLSpanElement> & { tone?: BadgeTone }) {
  return <span className={`pil-ds-badge pil-ds-badge-${tone} ${className}`.trim()} {...props} />;
}
