"use client"
import Link from "next/link"
import useSWR from "swr"
import { Inbox } from "lucide-react"
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts"
import { format, startOfDay, subDays } from "date-fns"
import { analyticsApi, customersApi, ticketsApi, type Customer, type Ticket } from "@/lib/api"
import { useAuthStore } from "@/lib/store"
import { timeAgoShort } from "@/lib/utils"
import { Card, CardHead, Chip, EmptyState, ErrorBanner, FrustrationMeter, PageHeader, StatusPill, Tile, Tiles } from "@/components/app/ui"
import { CHANNEL, sortQueue } from "@/components/app/tickets/Queue"
import { axisProps, ChartTip } from "@/components/app/charts"

type Summary = {
  total_tickets: number
  open_tickets: number
  escalated_tickets: number
  closed_tickets: number
  automation_rate?: number
}

function greeting() {
  const h = new Date().getHours()
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening"
}

function TicketLine({ t, name }: { t: Ticket; name: string }) {
  return (
    <Link href={`/dashboard/tickets/${t.id}`} className="group grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 rounded-lg px-3 py-2.5 hover:bg-hover">
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <span className="truncate font-medium">{name}</span>
          <span className="font-mono text-xs text-ink-3">{timeAgoShort(t.updated_at || t.created_at)}</span>
        </div>
        <p className="truncate text-ink-2">{t.subject}</p>
      </div>
      <div className="flex items-center gap-3">
        <FrustrationMeter value={t.frustration_score ?? 0} className="max-sm:hidden" />
        <StatusPill status={t.status} />
      </div>
    </Link>
  )
}

export default function DashboardPage() {
  const user = useAuthStore((s) => s.user)
  const summary = useSWR<Summary>("dashboard", () => analyticsApi.dashboard().then((r) => r.data), { refreshInterval: 30_000 })
  const tickets = useSWR("dashboard-tickets", () => ticketsApi.list({ limit: 100 }).then((r) => r.data), { refreshInterval: 30_000 })
  const { data: customers } = useSWR("customers-index", () => customersApi.list({ limit: 500 }).then((r) => r.data))
  const names = new Map((customers ?? []).map((c: Customer) => [c.id, c.full_name]))
  const name = (id: string) => names.get(id) ?? "Customer"

  const list = tickets.data ?? []
  const needsYou = list.filter((t) => ["ESCALATED", "AI_DRAFTED", "OPEN"].includes(t.status)).sort(sortQueue)
  const drafts = list.filter((t) => t.status === "AI_DRAFTED").length
  const recent = [...list].sort((a, b) => +new Date(b.updated_at || b.created_at) - +new Date(a.updated_at || a.created_at)).slice(0, 6)
  const s = summary.data
  // D-04/F-15: show the backend's automation rate when it provides one; otherwise label the
  // closed/total ratio honestly as a resolution rate.
  const rate =
    s?.automation_rate != null
      ? { label: "Automated", value: `${Math.round(s.automation_rate * 100)}%`, hint: "resolved with no agent reply" }
      : s && s.total_tickets > 0
      ? { label: "Resolution rate", value: `${Math.round((s.closed_tickets / s.total_tickets) * 100)}%`, hint: "resolved ÷ all tickets" }
      : { label: "Resolution rate", value: "–", hint: undefined }

  // Both breakdowns use the same list as "Needs you" (the newest 100 tickets).
  const channels = Object.entries(CHANNEL).map(([key, c]) => ({ key, label: c.label, n: list.filter((t) => t.channel === key).length }))
  const today = startOfDay(new Date())
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = subDays(today, 6 - i)
    const from = +d
    const to = from + 86_400_000
    return {
      day: format(d, "EEE"),
      date: format(d, "MMM d"),
      tickets: list.filter((t) => +new Date(t.created_at) >= from && +new Date(t.created_at) < to).length,
    }
  })
  const weekTotal = days.reduce((a, d) => a + d.tickets, 0)

  return (
    <div>
      <PageHeader
        title={`${greeting()}${user?.full_name ? `, ${user.full_name.split(" ")[0]}` : ""}`}
        description={
          s
            ? s.escalated_tickets
              ? `${s.escalated_tickets} escalated ${s.escalated_tickets === 1 ? "conversation needs" : "conversations need"} a human. Start there.`
              : "Nothing is escalated right now."
            : "Loading today's queue…"
        }
        actions={
          <Link
            href="/dashboard/tickets"
            className="inline-flex h-[30px] items-center gap-1.5 rounded-lg border border-ink bg-ink px-3 text-[12.5px] font-medium text-canvas hover:bg-ink/90"
          >
            <Inbox className="h-3.5 w-3.5" /> Open queue
          </Link>
        }
      />

      {summary.error && (
        <div className="mb-4">
          <ErrorBanner onRetry={() => summary.mutate()}>Couldn&apos;t load the summary.</ErrorBanner>
        </div>
      )}

      <Tiles className="mb-3.5">
        {s ? (
          <>
            <Tile label="Open" value={s.open_tickets} hint={`of ${s.total_tickets} total`} href="/dashboard/tickets?view=you" />
            <Tile
              label={
                <>
                  <Chip tone="ai" className="h-[18px] px-1.5 font-mono text-[10.5px] tracking-[0.06em]">
                    DRAFT
                  </Chip>
                  Drafts to review
                </>
              }
              value={tickets.data ? drafts : "–"}
              tone={drafts ? "ai" : undefined}
              hint="AI replies not yet sent"
              href="/dashboard/tickets?view=you"
            />
            <Tile
              label="Escalated"
              value={s.escalated_tickets}
              tone={s.escalated_tickets ? "crit" : undefined}
              hint="waiting on a human"
              href="/dashboard/tickets?view=esc"
            />
            <Tile label={rate.label} value={rate.value} hint={rate.hint} />
          </>
        ) : (
          Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="space-y-2 bg-panel px-4 py-4 shadow-[1px_0_0_rgb(var(--c-line))]">
              <div className="skeleton h-3 w-20" />
              <div className="skeleton h-6 w-12" />
            </div>
          ))
        )}
      </Tiles>

      <div className="grid gap-3.5 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <Card>
          <CardHead title="Needs you" aside="sorted by urgency" />
          <div className="p-1.5">
            {tickets.error ? (
              <div className="p-2">
                <ErrorBanner onRetry={() => tickets.mutate()}>Couldn&apos;t load tickets.</ErrorBanner>
              </div>
            ) : !tickets.data ? (
              Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="space-y-2 px-3 py-3">
                  <div className="skeleton h-3 w-1/3" />
                  <div className="skeleton h-3 w-2/3" />
                </div>
              ))
            ) : needsYou.length === 0 ? (
              <EmptyState title="All clear">Clario is handling everything that&apos;s come in.</EmptyState>
            ) : (
              needsYou.slice(0, 7).map((t) => <TicketLine key={t.id} t={t} name={name(t.customer_id)} />)
            )}
          </div>
        </Card>

        <Card>
          <CardHead title="Recent activity" />
          <div className="p-1.5">
            {!tickets.data ? (
              <div className="space-y-2 p-3">
                <div className="skeleton h-3 w-2/3" />
                <div className="skeleton h-3 w-1/2" />
              </div>
            ) : recent.length === 0 ? (
              <EmptyState title="No tickets yet">New conversations from web chat, email and your CRM will show up here.</EmptyState>
            ) : (
              <ul>
                {recent.map((t) => (
                  <li key={t.id}>
                    <Link href={`/dashboard/tickets/${t.id}`} className="flex items-center gap-3 rounded-lg px-3 py-2 hover:bg-hover">
                      <span className="min-w-0 flex-1 truncate">
                        <span className="font-medium">{name(t.customer_id)}</span>
                        <span className="text-ink-3"> · {t.subject}</span>
                      </span>
                      <span className="font-mono text-xs text-ink-3">{timeAgoShort(t.updated_at || t.created_at)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Card>
      </div>

      {list.length > 0 && (
        <div className="mt-3.5 grid gap-3.5 md:grid-cols-2">
          <Card>
            <CardHead title="Tickets by channel" aside={`latest ${list.length}`} />
            <div className="px-4 py-3">
              {channels.map((c) => {
                const share = Math.round((c.n / list.length) * 100)
                return (
                  <div key={c.key} className="grid grid-cols-[90px_1fr_44px] items-center gap-2.5 py-1.5 text-[12.5px]">
                    <span>{c.label}</span>
                    <span className="h-2 overflow-hidden rounded bg-sunken">
                      <span className="block h-full rounded bg-ink-2" style={{ width: `${share}%` }} />
                    </span>
                    <span className="text-right font-mono text-xs text-ink-2 tnum" title={`${c.n} of ${list.length} tickets`}>
                      {share}%
                    </span>
                  </div>
                )
              })}
            </div>
          </Card>
          <Card>
            <CardHead title="New tickets, last 7 days" aside={`${weekTotal} total`} />
            <div className="px-3 pb-2 pt-3">
              <ResponsiveContainer width="100%" height={140}>
                <BarChart data={days} margin={{ top: 4, right: 4, left: 0, bottom: 0 }} barCategoryGap="30%">
                  <CartesianGrid vertical={false} stroke="rgb(var(--c-line))" />
                  <XAxis dataKey="day" {...axisProps} axisLine={false} />
                  <YAxis {...axisProps} axisLine={false} allowDecimals={false} width={32} />
                  <Tooltip cursor={{ fill: "rgb(var(--c-hover))" }} content={<ChartTip labelKey="date" />} />
                  <Bar dataKey="tickets" name="Tickets" fill="rgb(var(--c-ink-2))" radius={[4, 4, 0, 0]} maxBarSize={30} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>
        </div>
      )}
    </div>
  )
}
