import type { HTMLAttributes } from "react";
export function Card({ className = "", ...props }: HTMLAttributes<HTMLElement>) {
  return <section className={`pil-ds-panel ${className}`.trim()} {...props} />;
}
