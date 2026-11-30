/** Who can see which part of TICK. Safe to import from the browser and from proxy.ts. */
export const ROLES = ["head", "marketing", "accountant", "sales_head", "team_head", "content"] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  head: "Head (everything)",
  marketing: "Marketing Head",
  accountant: "Accountant",
  sales_head: "Sales Head",
  team_head: "Team Head",
  content: "Content / Social media",
};

/** Roles that may approve content for publishing. `content` can draft and edit but never approve. */
export const APPROVER_ROLES: readonly Role[] = ["head", "marketing"];
export const canApprove = (role: Role) => APPROVER_ROLES.includes(role);

type Section = { href: string; label: string; roles: readonly Role[]; nav?: readonly Role[] };

// More specific paths first: access is decided by the first entry whose href the path starts with.
// `nav` (optional) limits who sees the entry in the sidebar; access still follows `roles`.
export const SECTIONS = [
  { href: "/overview", label: "Overview", roles: ["head", "marketing", "accountant", "sales_head"] },
  { href: "/receptionist", label: "Receptionist", roles: ["head", "marketing", "sales_head"] },
  { href: "/sales", label: "Sales", roles: ["head", "sales_head", "team_head"] },
  { href: "/marketing", label: "Marketing", roles: ["head", "marketing"] },
  { href: "/content", label: "Content", roles: ["head", "marketing", "content"] },
  { href: "/finance", label: "Finance", roles: ["head", "accountant"] },
  { href: "/settings/brand", label: "Brand", roles: ["head", "marketing"], nav: ["marketing"] },
  { href: "/settings", label: "Settings", roles: ["head"] },
] as const satisfies readonly Section[];

export function canSee(role: Role, href: string) {
  const s = SECTIONS.find((x) => href.startsWith(x.href));
  return !s || (s.roles as readonly Role[]).includes(role);
}

export function navFor(role: Role) {
  return SECTIONS.filter((s: Section) => (s.nav ?? s.roles).includes(role)).map(({ href, label }) => ({ href, label }));
}

export function homeFor(role: Role) {
  return SECTIONS.find((s) => (s.roles as readonly Role[]).includes(role))?.href ?? "/overview";
}
