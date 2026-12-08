import {
  LayoutDashboard, Inbox, Users, BarChart3, UserCog, BookOpen, ShieldCheck, SlidersHorizontal, MessageSquare,
  type LucideIcon,
} from "lucide-react"

export type Role = "owner" | "tenant_admin" | "manager" | "agent" | "admin"

export type NavItem = { href: string; label: string; icon: LucideIcon; roles: Role[] }

const ALL_TENANT: Role[] = ["owner", "tenant_admin", "manager", "agent"]

/**
 * Single source of truth for dashboard routes: drives both the rail and the
 * layout's access guard (checklist F-04). Mirrors backend permissions:
 * analytics + settings are owner-only, KB/team/policies are owner + tenant_admin.
 */
export const DASHBOARD_NAV: NavItem[] = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard, roles: ALL_TENANT },
  { href: "/dashboard/tickets", label: "Tickets", icon: Inbox, roles: ALL_TENANT },
  { href: "/dashboard/customers", label: "Customers", icon: Users, roles: ["owner", "tenant_admin", "manager"] },
  { href: "/dashboard/analytics", label: "Analytics", icon: BarChart3, roles: ["owner"] },
  { href: "/dashboard/team", label: "Team", icon: UserCog, roles: ["owner", "tenant_admin"] },
  { href: "/dashboard/kb", label: "Knowledge Base", icon: BookOpen, roles: ["owner", "tenant_admin"] },
  { href: "/dashboard/policies", label: "Policies", icon: ShieldCheck, roles: ["owner", "tenant_admin"] },
  { href: "/dashboard/ai", label: "AI Chat", icon: MessageSquare, roles: ["agent"] },
  { href: "/dashboard/settings", label: "Settings", icon: SlidersHorizontal, roles: ["owner"] },
]

export function navFor(role: string | undefined) {
  return DASHBOARD_NAV.filter((n) => n.roles.includes((role ?? "agent") as Role))
}

/** The nav entry that owns `pathname` (longest matching prefix). */
export function routeFor(pathname: string) {
  return [...DASHBOARD_NAV]
    .sort((a, b) => b.href.length - a.href.length)
    .find((n) => pathname === n.href || pathname.startsWith(n.href + "/"))
}

/** Mirrors backend S-10: supervisors may reopen, reassign, set OPEN/AI_DRAFTED and create customers. */
export function isSupervisor(role: string | undefined) {
  return role === "owner" || role === "tenant_admin" || role === "manager" || role === "admin"
}

/** Statuses an agent may set (backend S-10). */
export const AGENT_STATUSES = ["WAITING_CUSTOMER", "ESCALATED", "CLOSED"]

export function canAccess(role: string | undefined, pathname: string) {
  const route = routeFor(pathname)
  return !route || route.roles.includes((role ?? "agent") as Role)
}
