"use client"
import { useMemo, useState } from "react"
import useSWR from "swr"
import { Loader2, Search } from "lucide-react"
import { api } from "@/lib/api"
import { cn, formatDate } from "@/lib/utils"
import { errorMessage, toast } from "@/hooks/useToast"
import { Button, Card, EmptyState, ErrorBanner, PageHeader } from "@/components/app/ui"

interface Tenant {
  id: string
  name: string
  slug: string
  plan: string
  is_active: boolean
  ticket_count: number
  user_count: number
  created_at: string
}

interface Stats {
  total_tenants: number
  active_tenants: number
  inactive_tenants?: number
  total_users: number
  total_tickets: number
}

export default function AdminDashboard() {
  const stats = useSWR<Stats>("admin-stats", () => api.get("/api/admin/stats").then((r) => r.data))
  const tenants = useSWR<Tenant[]>("admin-tenants", () => api.get("/api/admin/tenants").then((r) => r.data))
  const [toggling, setToggling] = useState<string | null>(null)
  const [q, setQ] = useState("")

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase()
    const list = tenants.data ?? []
    return needle ? list.filter((t) => `${t.name} ${t.slug}`.toLowerCase().includes(needle)) : list
  }, [tenants.data, q])

  const toggleTenant = async (t: Tenant) => {
    setToggling(t.id)
    try {
      const res = await api.patch(`/api/admin/tenants/${t.id}/toggle`, {})
      const active: boolean = res.data?.is_active ?? !t.is_active
      await tenants.mutate((prev) => prev?.map((x) => (x.id === t.id ? { ...x, is_active: active } : x)), { revalidate: false })
      stats.mutate()
      toast({
        title: active ? `${t.name} reactivated` : `${t.name} deactivated`,
        description: active ? "Its users can sign in again." : "Its users are signed out and can't sign in.",
        action: {
          label: "Undo",
          onClick: () =>
            api
              .patch(`/api/admin/tenants/${t.id}/toggle`, {})
              .then(() => {
                tenants.mutate()
                stats.mutate()
              })
              .catch((err) => toast({ title: "Couldn't undo", description: errorMessage(err), variant: "destructive" })),
        },
      })
    } catch (err) {
      toast({ title: `Couldn't update ${t.name}`, description: errorMessage(err), variant: "destructive" })
    } finally {
      setToggling(null)
    }
  }

  const s = stats.data
  const facts: [string, number | undefined][] = [
    ["Companies", s?.total_tenants],
    ["Active", s?.active_tenants],
    ["Users", s?.total_users],
    ["Tickets", s?.total_tickets],
  ]

  return (
    <div>
      <PageHeader title="Companies" description="Every workspace on the platform. Deactivating a company blocks all of its users immediately." />

      <dl className="mb-6 grid grid-cols-4 gap-px overflow-hidden rounded-xl border border-line bg-line max-[640px]:grid-cols-2">
        {facts.map(([label, v]) => (
          <div key={label} className="bg-panel px-4 py-3">
            <dt className="text-xs text-ink-3">{label}</dt>
            <dd className="mt-0.5 font-mono text-[15px] font-medium tnum">{v === undefined ? <span className="skeleton inline-block h-4 w-10" /> : v.toLocaleString()}</dd>
          </div>
        ))}
      </dl>

      <div className="mb-2.5 flex items-center gap-3">
        <label className="flex h-[30px] w-full max-w-[280px] items-center gap-2 rounded-lg border border-line bg-panel px-2.5 text-ink-3 focus-within:border-ink-3">
          <Search className="h-3.5 w-3.5 flex-none" />
          <span className="sr-only">Filter companies</span>
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Filter by name or slug"
            className="w-full bg-transparent text-[13px] text-ink outline-none placeholder:text-ink-3"
          />
        </label>
        <span className="ml-auto font-mono text-xs text-ink-3 tnum">{rows.length}</span>
      </div>

      {tenants.error ? (
        <ErrorBanner onRetry={() => tenants.mutate()}>Couldn&apos;t load companies. {errorMessage(tenants.error)}</ErrorBanner>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-[13px]">
              <thead>
                <tr className="border-b border-line text-left text-xs text-ink-3">
                  <th className="px-4 py-2.5 font-medium">Company</th>
                  <th className="px-4 py-2.5 font-medium">Plan</th>
                  <th className="px-4 py-2.5 text-right font-medium">Users</th>
                  <th className="px-4 py-2.5 text-right font-medium">Tickets</th>
                  <th className="px-4 py-2.5 font-medium">Joined</th>
                  <th className="px-4 py-2.5 font-medium">Status</th>
                  <th className="px-4 py-2.5" />
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {tenants.isLoading &&
                  Array.from({ length: 4 }).map((_, i) => (
                    <tr key={i}>
                      <td className="px-4 py-3" colSpan={7}>
                        <div className="skeleton h-3 w-2/3" />
                      </td>
                    </tr>
                  ))}
                {rows.map((t) => (
                  <tr key={t.id} className={cn("hover:bg-hover", !t.is_active && "text-ink-3")}>
                    <td className="px-4 py-2.5">
                      <p className={cn("font-medium", t.is_active ? "text-ink" : "text-ink-2")}>{t.name}</p>
                      <p className="font-mono text-[11.5px] text-ink-3">{t.slug}</p>
                    </td>
                    <td className="px-4 py-2.5 capitalize">{t.plan || "–"}</td>
                    <td className="px-4 py-2.5 text-right font-mono tnum">{t.user_count.toLocaleString()}</td>
                    <td className="px-4 py-2.5 text-right font-mono tnum">{t.ticket_count.toLocaleString()}</td>
                    <td className="px-4 py-2.5 text-ink-3">{t.created_at ? formatDate(t.created_at) : "–"}</td>
                    <td className="px-4 py-2.5">
                      <span
                        className={cn(
                          "inline-flex h-5 items-center gap-1.5 rounded-full px-2 text-[11.5px] font-medium",
                          t.is_active ? "bg-ok-soft text-ok" : "bg-sunken text-ink-2"
                        )}
                      >
                        <span className="h-[5px] w-[5px] rounded-full bg-current opacity-80" />
                        {t.is_active ? "Active" : "Inactive"}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <Button size="sm" variant={t.is_active ? "danger" : "default"} onClick={() => toggleTenant(t)} disabled={toggling === t.id}>
                        {toggling === t.id && <Loader2 className="h-3 w-3 animate-spin" />}
                        {t.is_active ? "Deactivate" : "Reactivate"}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!tenants.isLoading && rows.length === 0 && <EmptyState title={q ? "No matches" : "No companies yet"} />}
        </Card>
      )}
    </div>
  )
}
