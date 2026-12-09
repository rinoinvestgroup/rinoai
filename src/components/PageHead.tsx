import type { ReactNode } from "react";

export function PageHead({ title, sub, action }: { title: string; sub?: string; action?: ReactNode }) {
  return (
    <header className="tk-top">
      <div><h1 className="tk-title">{title}</h1>{sub && <p className="tk-sub">{sub}</p>}</div>
      {action}
    </header>
  );
}
