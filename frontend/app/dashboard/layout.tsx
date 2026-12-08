"use client"
import { useEffect } from "react"
import { usePathname, useRouter } from "next/navigation"
import useSWR, { mutate } from "swr"
import AppShell from "@/components/app/AppShell"
import RealtimeProvider from "@/components/app/RealtimeProvider"
import { useAuthStore } from "@/lib/store"
import { useWebSocket } from "@/hooks/useWebSocket"
import { toast } from "@/hooks/useToast"
import { analyticsApi } from "@/lib/api"
import { canAccess, navFor } from "@/lib/roles"

function Pulse() {
  const router = useRouter()
  const { data } = useSWR("dashboard", () => analyticsApi.dashboard().then((r) => r.data), { refreshInterval: 30_000 })

  const status = useWebSocket((event) => {
    if (event.event.startsWith("ticket.")) mutate("dashboard")
    if (event.event === "ticket.escalated") {
      const id = String(event.data.ticket_id ?? "")
      toast({
        title: "Ticket escalated",
        description: "A customer crossed the frustration threshold.",
        variant: "destructive",
        action: id ? { label: "Open", onClick: () => router.push(`/dashboard/tickets/${id}`) } : undefined,
      })
    }
    if (event.event === "ticket.sla_breached") {
      const id = String(event.data.ticket_id ?? "")
      const hours = event.data.max_response_time_hours
      toast({
        title: "Response time missed",
        description: `A ticket has waited longer than ${hours ?? "the"}${hours ? "h" : ""} target without a reply.`,
        action: id ? { label: "Open", onClick: () => router.push(`/dashboard/tickets/${id}`) } : undefined,
      })
    }
    if (event.event === "ticket.created") toast({ title: "New ticket", description: "A new support conversation just started." })
  })

  return (
    <>
      {data && (
        <>
          <span>
            Open<b className="ml-1 font-mono text-[12.5px] font-medium text-ink tnum">{data.open_tickets}</b>
          </span>
          <span>
            Escalated
            <b className={`ml-1 font-mono text-[12.5px] font-medium tnum ${data.escalated_tickets ? "text-crit" : "text-ink"}`}>
              {data.escalated_tickets}
            </b>
          </span>
        </>
      )}
      <span className="inline-flex items-center gap-1.5" title={`Realtime: ${status}`}>
        <i
          className={`h-1.5 w-1.5 rounded-full ${
            status === "live" ? "bg-ok shadow-[0_0_0_3px_rgb(var(--c-ok-soft))]" : status === "connecting" ? "bg-warn" : "bg-ink-3"
          }`}
        />
        {status === "live" ? "Live" : status === "connecting" ? "Connecting" : "Offline"}
      </span>
    </>
  )
}

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { token, user, hasHydrated } = useAuthStore()
  const router = useRouter()
  const pathname = usePathname()
  const role = user?.role
  const allowed = canAccess(role, pathname)
  const nav = navFor(role)

  const { data: summary } = useSWR(token ? "dashboard" : null, () => analyticsApi.dashboard().then((r) => r.data))

  useEffect(() => {
    if (!hasHydrated) return
    if (!token) router.replace("/login")
    else if (role === "admin") router.replace("/admin")
    else if (!allowed) router.replace("/dashboard")
  }, [token, role, allowed, hasHydrated, router])

  if (!hasHydrated || !token || role === "admin" || !allowed) return null

  return (
    <RealtimeProvider>
      <AppShell
        nav={nav}
        section="Workspace"
        pulse={<Pulse />}
        badgeHref={summary?.escalated_tickets ? "/dashboard/tickets" : undefined}
        fullBleed={pathname.startsWith("/dashboard/tickets")}
      >
        {children}
      </AppShell>
    </RealtimeProvider>
  )
}
