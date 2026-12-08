"use client"
import { forwardRef } from "react"
import { Mail, MessageCircle, MessageSquare, Plus, Search } from "lucide-react"
import type { Ticket } from "@/lib/api"
import { cn, timeAgoShort } from "@/lib/utils"
import { Button, EmptyState, ErrorBanner, FrustrationMeter, StatusPill } from "@/components/app/ui"

export const CHANNEL: Record<string, { icon: typeof Mail; label: string }> = {
  whatsapp: { icon: MessageCircle, label: "WhatsApp" },
  email: { icon: Mail, label: "Email" },
  web_chat: { icon: MessageSquare, label: "Web chat" },
}

export const VIEWS = [
  { key: "you", label: "Needs you", match: (s: string) => ["ESCALATED", "AI_DRAFTED", "OPEN"].includes(s) },
  { key: "esc", label: "Escalated", match: (s: string) => s === "ESCALATED", hot: true },
  { key: "wait", label: "Waiting", match: (s: string) => s === "WAITING_CUSTOMER" },
  { key: "done", label: "Resolved", match: (s: string) => s === "CLOSED" },
] as const
export type ViewKey = (typeof VIEWS)[number]["key"]

const PRIORITY: Record<string, number> = { ESCALATED: 0, AI_DRAFTED: 1, OPEN: 2, WAITING_CUSTOMER: 3, CLOSED: 4 }

/** Escalations first (most frustrated on top), then drafts awaiting review, then newest. */
export function sortQueue(a: Ticket, b: Ticket) {
  return (
    (PRIORITY[a.status] ?? 9) - (PRIORITY[b.status] ?? 9) ||
    (a.status === "ESCALATED" ? b.frustration_score - a.frustration_score : 0) ||
    +new Date(b.created_at) - +new Date(a.created_at)
  )
}

type Props = {
  view: ViewKey
  onView: (v: ViewKey) => void
  counts: Record<ViewKey, number>
  search: string
  onSearch: (s: string) => void
  rows: Ticket[]
  selectedId?: string
  onSelect: (id: string) => void
  customerName: (id: string) => string
  loading: boolean
  error: boolean
  onRetry: () => void
  canLoadMore: boolean
  loadingMore: boolean
  onLoadMore: () => void
  unseen: Set<string>
  onNew: () => void
}

const Queue = forwardRef<HTMLDivElement, Props>(function Queue(p, ref) {
  return (
    <section aria-label="Ticket queue" className="flex min-h-0 flex-col border-r border-line bg-canvas">
      <div className="space-y-2.5 px-3 pb-2.5 pl-4 pt-3.5">
        <div className="flex items-center justify-between">
          <h2 className="flex items-baseline gap-2 text-[15px] font-semibold tracking-[-0.01em]">
            Queue <span className="font-mono text-xs font-normal text-ink-3 tnum">{p.rows.length}</span>
          </h2>
          <Button size="sm" onClick={p.onNew}>
            <Plus className="h-3.5 w-3.5" /> New ticket
          </Button>
        </div>
        <div role="group" aria-label="Filter" className="flex gap-0.5 overflow-x-auto rounded-lg bg-sunken p-0.5 [scrollbar-width:none]">
          {VIEWS.map((v) => {
            const n = p.counts[v.key]
            const on = p.view === v.key
            return (
              <button
                key={v.key}
                aria-pressed={on}
                onClick={() => p.onView(v.key)}
                className={cn(
                  "inline-flex h-[26px] flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-1.5 text-[12.5px] text-ink-2 hover:text-ink",
                  on && "bg-panel font-medium text-ink shadow-[0_1px_2px_rgba(0,0,0,.06),0_0_0_1px_rgb(var(--c-line))]"
                )}
              >
                {v.label}
                <span className={cn("font-mono text-[11px] text-ink-3 tnum", on && "hot" in v && n > 0 && "text-crit")}>{n}</span>
              </button>
            )
          })}
        </div>
        <label className="flex h-[30px] items-center gap-2 rounded-lg border border-line bg-panel px-2.5 text-ink-3 focus-within:border-ink-3">
          <Search className="h-3.5 w-3.5 flex-none" />
          <span className="sr-only">Search tickets</span>
          <input
            value={p.search}
            onChange={(e) => p.onSearch(e.target.value)}
            placeholder="Filter by subject or customer"
            className="w-full bg-transparent text-[13px] text-ink outline-none placeholder:text-ink-3"
          />
        </label>
      </div>

      <div ref={ref} role="listbox" aria-label="Tickets" className="flex-1 overflow-y-auto px-2 pb-4 pt-1">
        {p.error && (
          <div className="px-1 pb-2">
            <ErrorBanner onRetry={p.onRetry}>Couldn&apos;t load tickets.</ErrorBanner>
          </div>
        )}
        {p.loading &&
          Array.from({ length: 7 }).map((_, i) => (
            <div key={i} className="space-y-2 px-3 py-3">
              <div className="skeleton h-3 w-2/5" />
              <div className="skeleton h-3 w-4/5" />
            </div>
          ))}
        {!p.loading && !p.error && p.rows.length === 0 && (
          <EmptyState title={p.search ? "No matches" : "Nothing here"}>
            {p.search ? "Try a different search, or check another view." : "Clario is handling the rest."}
          </EmptyState>
        )}
        {p.rows.map((t) => {
          const ch = CHANNEL[t.channel] ?? CHANNEL.web_chat
          const selected = t.id === p.selectedId
          const unseen = p.unseen.has(t.id)
          return (
            <button
              key={t.id}
              role="option"
              aria-selected={selected}
              data-id={t.id}
              onClick={() => p.onSelect(t.id)}
              className={cn(
                "relative mb-px block w-full rounded-lg border border-transparent py-2.5 pl-3 pr-2.5 text-left hover:bg-hover",
                selected && "border-line bg-panel shadow-[0_1px_2px_rgba(0,0,0,.04)] hover:bg-panel"
              )}
            >
              {unseen && <span className="absolute left-[3px] top-4 h-[5px] w-[5px] rounded-full bg-ai" aria-label="Updated" />}
              <div className="flex items-center gap-[7px] text-ink-3">
                <ch.icon className="h-3.5 w-3.5 flex-none" strokeWidth={1.7} aria-label={ch.label} />
                <span className={cn("min-w-0 flex-1 truncate font-medium text-ink", unseen && "font-semibold")}>{p.customerName(t.customer_id)}</span>
                <span className="font-mono text-xs tnum">{timeAgoShort(t.updated_at || t.created_at)}</span>
              </div>
              <div className="mb-2 mt-[3px] truncate text-ink-2">{t.subject}</div>
              <div className="flex items-center gap-2">
                <StatusPill status={t.status} />
                <FrustrationMeter value={t.frustration_score ?? 0} className="ml-auto" />
              </div>
            </button>
          )
        })}
        {p.canLoadMore && !p.loading && (
          <div className="px-1 pt-2">
            <Button className="w-full" onClick={p.onLoadMore} disabled={p.loadingMore}>
              {p.loadingMore ? "Loading…" : "Load older tickets"}
            </Button>
          </div>
        )}
      </div>
    </section>
  )
})

export default Queue
