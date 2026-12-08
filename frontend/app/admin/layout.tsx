"use client"
import { useEffect } from "react"
import { useRouter } from "next/navigation"
import { Building2 } from "lucide-react"
import AppShell from "@/components/app/AppShell"
import { useAuthStore } from "@/lib/store"
import type { NavItem } from "@/lib/roles"

// One entry: the old "Dashboard" and "MSME Companies" both pointed at /admin (checklist F-17).
const ADMIN_NAV: NavItem[] = [{ href: "/admin", label: "Companies", icon: Building2, roles: ["admin"] }]

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const { user, token, hasHydrated } = useAuthStore()
  const router = useRouter()

  useEffect(() => {
    if (!hasHydrated) return
    if (!token) {
      router.replace("/login")
      return
    }
    if (user && user.role !== "admin") router.replace("/dashboard")
  }, [user, token, hasHydrated, router])

  if (!hasHydrated || !token || user?.role !== "admin") return null

  return (
    <AppShell nav={ADMIN_NAV} section="Platform admin">
      {children}
    </AppShell>
  )
}
