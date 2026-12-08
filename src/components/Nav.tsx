"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { matches } from "@/lib/roles";

export function Nav({ items, badges = {} }: { items: { href: string; label: string }[]; badges?: Record<string, number> }) {
  const path = usePathname();
  return (
    <nav className="tk-nav">
      {items.map((it, i) => (
        <Link key={it.href} href={it.href} aria-current={matches(it.href, path) ? "page" : undefined}>
          <span className="num">{String(i + 1).padStart(2, "0")}</span>{it.label}
          {badges[it.href] ? <span className="tk-badge" aria-label={`${badges[it.href]} waiting`}>{badges[it.href]}</span> : null}
        </Link>
      ))}
    </nav>
  );
}
