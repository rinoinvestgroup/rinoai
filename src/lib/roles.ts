/** Who can see which part of TICK. Safe to import from the browser and from proxy.ts. */
export const ROLES = ["head", "marketing", "accountant", "sales_head", "team_head"] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  head: "Head (everything)",
  marketing: "Marketing Head",
  accountant: "Accountant",
  sales_head: "Sales Head",
  team_head: "Team Head",
};

export const SECTIONS = [
  { href: "/overview", label: "Overview", roles: ["head", "marketing", "accountant", "sales_head"] },
  { href: "/receptionist", label: "Receptionist", roles: ["head", "marketing", "sales_head"] },
  { href: "/sales", label: "Sales", roles: ["head", "sales_head", "team_head"] },
  { href: "/marketing", label: "Marketing", roles: ["head", "marketing"] },
  { href: "/finance", label: "Finance", roles: ["head", "accountant"] },
  { href: "/settings", label: "Settings", roles: ["head"] },
] as const satisfies readonly { href: string; label: string; roles: readonly Role[] }[];

export function canSee(role: Role, href: string) {
  const s = SECTIONS.find((x) => href.startsWith(x.href));
  return !s || (s.roles as readonly Role[]).includes(role);
}

export function homeFor(role: Role) {
  return SECTIONS.find((s) => (s.roles as readonly Role[]).includes(role))?.href ?? "/overview";
}
