"use client"
import { useState } from "react"
import { Copy, ExternalLink, X } from "lucide-react"
import type { Customer, Ticket } from "@/lib/api"
import { cn, formatDate, timeAgo, timeAgoShort } from "@/lib/utils"
import { Avatar, Button, frustrationLevel, SectionLabel, StatusPill, useEscalationThreshold } from "@/components/app/ui"
import { CHANNEL } from "./Queue"

type Props = {
  ticket?: Ticket
  customer?: Customer
  history: Ticket[]
  canShare: boolean
  supervisor: boolean
  onClose: () => void
  onSelect: (id: string) => void
  onStatus: (s: string) => void
  busy: boolean
}

function FrustrationGauge({ value }: { value: number }) {
  const threshold = useEscalationThreshold()
  const lv = frustrationLevel(value, threshold)
  const pct = Math.round(Math.min(1, Math.max(0, value)) * 100)
  return (
    <div>
      <div className="relative h-2 rounded-full bg-sunken">
        <div
          className={cn("absolute inset-y-0 left-0 rounded-full", lv === "high" ? "bg-crit" : lv === "mid" ? "bg-warn" : "bg-ink-3")}
          style={{ width: `${pct}%` }}
        />
        <div
          className="absolute -bottom-1 -top-1 w-px border-l border-dashed border-crit/70"
          style={{ left: `${threshold * 100}%` }}
          aria-hidden
        />
      </div>
      <div className="mt-1.5 flex justify-between text-[11.5px] text-ink-3">
        <span>calm</span>
        <span className="font-mono text-crit/80">escalates at {threshold.toFixed(2)}</span>
        <span>upset</span>
      </div>
    </div>
  )
}

export default function ContextPanel({ ticket, customer, history, canShare, supervisor, onClose, onSelect, onStatus, busy }: Props) {
  const [copied, setCopied] = useState(false)
  if (!ticket) return <aside className="bg-canvas" aria-label="Customer context" />

  const shareUrl = ticket.share_token && typeof window !== "undefined" ? `${window.location.origin}/ticket/${ticket.share_token}` : null
  const ch = CHANNEL[ticket.channel] ?? CHANNEL.web_chat
  const name = customer?.full_name ?? "Customer"

  return (
    <aside aria-label="Customer context" className="h-full overflow-y-auto border-l border-line bg-canvas">
      <div className="flex items-center justify-between px-4 pt-3.5">
        <span className="text-xs text-ink-3">Customer</span>
        <button className="grid h-7 w-7 place-items-center rounded-lg text-ink-2 hover:bg-hover min-[1280px]:hidden" aria-label="Close" onClick={onClose}>
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="grid grid-cols-[40px_1fr] items-center gap-3 border-b border-line px-4 pb-4 pt-3">
        <Avatar name={name} className="h-10 w-10 text-sm" />
        <div className="min-w-0">
          <h3 className="flex items-center gap-2 truncate text-[14.5px] font-semibold">
            {name}
            {customer?.is_vip && <span className="rounded bg-ai-soft px-1.5 py-px font-mono text-[10.5px] font-medium tracking-[0.04em] text-ai-ink">VIP</span>}
          </h3>
          <p className="text-[12.5px] text-ink-3">
            {customer ? `Customer since ${formatDate(customer.created_at)}` : "Loading…"}
          </p>
        </div>
      </div>

      <div className="border-b border-line px-4 py-3.5">
        <dl className="grid grid-cols-[auto_1fr] gap-x-3.5 gap-y-1.5 text-[12.5px]">
          {customer?.email && (
            <>
              <dt className="text-ink-3">Email</dt>
              <dd className="truncate text-right font-mono text-xs">
                <a className="hover:underline" href={`mailto:${customer.email}`}>
                  {customer.email}
                </a>
              </dd>
            </>
          )}
          {customer?.phone && (
            <>
              <dt className="text-ink-3">Phone</dt>
              <dd className="text-right font-mono text-xs">{customer.phone}</dd>
            </>
          )}
          <dt className="text-ink-3">Source</dt>
          <dd className="text-right capitalize">{customer?.crm_source ?? "Direct"}</dd>
          <dt className="text-ink-3">Channel</dt>
          <dd className="text-right">{ch.label}</dd>
          <dt className="text-ink-3">Last update</dt>
          <dd className="text-right">{timeAgo(ticket.updated_at || ticket.created_at)}</dd>
        </dl>
      </div>

      <div className="border-b border-line px-4 py-3.5">
        <SectionLabel aside={<span className="font-mono text-ink tnum">{(ticket.frustration_score ?? 0).toFixed(2)}</span>}>Frustration</SectionLabel>
        <FrustrationGauge value={ticket.frustration_score ?? 0} />
      </div>

      <div className="border-b border-line px-4 py-3.5">
        <SectionLabel>Quick actions</SectionLabel>
        <div className="flex flex-wrap gap-1.5">
          {ticket.status !== "CLOSED" && (
            <Button onClick={() => onStatus("CLOSED")} disabled={busy}>
              Mark resolved
            </Button>
          )}
          {ticket.status !== "ESCALATED" && ticket.status !== "CLOSED" && (
            <Button variant="danger" onClick={() => onStatus("ESCALATED")} disabled={busy}>
              Escalate
            </Button>
          )}
          {ticket.status === "CLOSED" && supervisor && (
            <Button onClick={() => onStatus("OPEN")} disabled={busy}>
              Reopen
            </Button>
          )}
        </div>
      </div>

      <div className="border-b border-line px-4 py-3.5">
        <SectionLabel>Other tickets</SectionLabel>
        {history.length ? (
          <ul className="grid gap-0.5">
            {history.slice(0, 6).map((h) => (
              <li key={h.id}>
                <button onClick={() => onSelect(h.id)} className="-mx-2 grid w-[calc(100%+16px)] grid-cols-[1fr_auto] gap-x-2.5 gap-y-0.5 rounded-md px-2 py-1.5 text-left hover:bg-hover">
                  <span className="truncate">{h.subject}</span>
                  <span className="font-mono text-xs text-ink-3">{timeAgoShort(h.created_at)}</span>
                  <span className="col-span-2">
                    <StatusPill status={h.status} />
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-ink-3">First conversation with this customer.</p>
        )}
      </div>

      {canShare && shareUrl && (
        <div className="px-4 py-3.5">
          <SectionLabel>Customer link</SectionLabel>
          <p className="mb-2.5 text-[12.5px] text-ink-3">
            Anyone with this link can read the public conversation and reply as the customer. Share it only with {name.split(" ")[0]}.
          </p>
          <div className="flex gap-1.5">
            <Button
              className="flex-1"
              onClick={() =>
                navigator.clipboard.writeText(shareUrl).then(() => {
                  setCopied(true)
                  setTimeout(() => setCopied(false), 2000)
                })
              }
            >
              <Copy className="h-3.5 w-3.5" /> {copied ? "Copied" : "Copy link"}
            </Button>
            <Button aria-label="Open customer view" title="Open customer view" onClick={() => window.open(shareUrl, "_blank", "noopener")}>
              <ExternalLink className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      )}
    </aside>
  )
}
