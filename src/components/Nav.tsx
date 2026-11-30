"use client";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";

export function Nav({ items }: { items: { href: string; label: string }[] }) {
  const path = usePathname();
  const sp = useSearchParams();
  const d = sp.get("d");
  return (
    <nav className="tk-nav">
      {items.map((it, i) => (
        <Link key={it.href} href={d && it.href !== "/settings" ? `${it.href}?d=${d}` : it.href} aria-current={path.startsWith(it.href) ? "page" : undefined}>
          <span className="num">{String(i + 1).padStart(2, "0")}</span>{it.label}
        </Link>
      ))}
    </nav>
  );
}

export function Period({ options = [7, 14, 28, 90] }: { options?: number[] }) {
  const path = usePathname();
  const sp = useSearchParams();
  const cur = Number(sp.get("d") ?? 14);
  return (
    <div className="tk-period" role="group" aria-label="Period">
      {options.map((o) => <Link key={o} href={`${path}?d=${o}`} aria-current={cur === o ? "true" : undefined}>{o}d</Link>)}
    </div>
  );
}
