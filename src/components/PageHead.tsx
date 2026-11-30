import { Suspense } from "react";
import { Period } from "./Nav";

export function PageHead({ title, sub, period = true }: { title: string; sub?: string; period?: boolean }) {
  return (
    <header className="tk-top">
      <div><h1 className="tk-title">{title}</h1>{sub && <p className="tk-sub">{sub}</p>}</div>
      {period && <Suspense><Period /></Suspense>}
    </header>
  );
}
