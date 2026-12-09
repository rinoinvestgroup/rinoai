/** Who can see which part of TICK. Safe to import from the browser and from proxy.ts. */
export const ROLES = ["admin", "approver", "editor"] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  admin: "Admin (everything)",
  approver: "Approver",
  editor: "Editor (can't approve)",
};

/** Roles from the old command centre → new roles (sessions and user rows created before the scope reset). */
const LEGACY: Record<string, Role> = { head: "admin", marketing: "approver", content: "editor", accountant: "editor", sales_head: "editor", team_head: "editor" };
export function normalizeRole(r: string | null | undefined): Role {
  if (r && (ROLES as readonly string[]).includes(r)) return r as Role;
  return LEGACY[r ?? ""] ?? "editor";
}

/** Only these roles may approve content for publishing (rule 1). */
export const APPROVER_ROLES: readonly Role[] = ["admin", "approver"];
export const canApprove = (role: Role) => APPROVER_ROLES.includes(role);

type Section = { href: string; label: string; roles: readonly Role[]; nav?: readonly Role[] };
const ALL: readonly Role[] = ["admin", "approver", "editor"];

// More specific paths first: access is decided by the first entry whose href the path starts with.
// `nav` (optional) limits who sees the entry in the sidebar; access still follows `roles`.
// "/" (Dashboard) only matches itself.
export const SECTIONS = [
  { href: "/", label: "Dashboard", roles: ALL },
  { href: "/calendar", label: "Calendar", roles: ALL },
  { href: "/ideas", label: "Ideas", roles: ALL },
  { href: "/create", label: "Create", roles: ALL },
  { href: "/approvals", label: "Approvals", roles: ALL },
  { href: "/library", label: "Library", roles: ALL },
  { href: "/results", label: "Results", roles: ALL },
  { href: "/settings/accounts", label: "Accounts", roles: ["admin"], nav: [] },
  { href: "/settings/users", label: "Users", roles: ["admin"], nav: [] },
  { href: "/settings/ai", label: "AI", roles: ["admin", "approver"], nav: [] },
  { href: "/settings/canva", label: "Canva", roles: ["admin", "approver"], nav: [] },
  { href: "/settings", label: "Settings", roles: ["admin", "approver"] },
] as const satisfies readonly Section[];

export const matches = (sectionHref: string, path: string) => (sectionHref === "/" ? path === "/" : path === sectionHref || path.startsWith(`${sectionHref}/`));

export function canSee(role: Role, href: string) {
  const path = href.split("?")[0];
  const s = SECTIONS.find((x) => matches(x.href, path));
  return !s || (s.roles as readonly Role[]).includes(role);
}

export function navFor(role: Role) {
  return SECTIONS.filter((s: Section) => (s.nav ?? s.roles).includes(role)).map(({ href, label }) => ({ href, label }));
}

/** Home is the Dashboard for every role. */
export function homeFor(role: Role) {
  void role; // same home for every role
  return "/";
}
