"use client";
import { useFormStatus } from "react-dom";

/** A form's submit button that shows a "working" label and can't be pressed twice while the action runs. */
export function SubmitButton({ children, pending, className = "tk-btn", disabled, title }: { children: React.ReactNode; pending?: string; className?: string; disabled?: boolean; title?: string }) {
  const s = useFormStatus();
  return <button className={className} disabled={disabled || s.pending} title={title} aria-busy={s.pending}>{s.pending ? pending ?? "Working…" : children}</button>;
}
