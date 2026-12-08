"use client"
import { useEffect, useMemo, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import useSWR from "swr"
import { Search } from "lucide-react"
import { customersApi, ticketsApi, type Customer, type Ticket } from "@/lib/api"
import type { NavItem } from "@/lib/roles"
import { cn } from "@/lib/utils"
import { VIEWS } from "@/components/app/tickets/Queue"

type Command = { group: string; label: string; hint?: string; run: () => void }

export default function CommandPalette({
  open,
  onClose,
  nav,
  extra = [],
}: {
  open: boolean
  onClose: () => void
  nav: NavItem[]
  extra?: Command[]
}) {
  const router = useRouter()
  const [q, setQ] = useState("")
  const [index, setIndex] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLUListElement>(null)

  const canSeeTickets = nav.some((n) => n.href === "/dashboard/tickets")
  const { data: tickets } = useSWR(open && canSeeTickets ? ["palette-tickets"] : null, () =>
    ticketsApi.list({ limit: 100 }).then((r) => r.data)
  )

  // Same cache key as the ticket workspace, so names are usually already loaded.
  const { data: customers } = useSWR(open && canSeeTickets ? "customers-index" : null, () =>
    customersApi.list({ limit: 500 }).then((r) => r.data)
  )

  useEffect(() => {
    if (open) {
      setQ("")
      setIndex(0)
      requestAnimationFrame(() => inputRef.current?.focus())
    }
  }, [open])

  const items = useMemo(() => {
    const names = new Map((customers ?? []).map((c: Customer) => [c.id, c.full_name]))
    const all: Command[] = [
      ...nav.map((n) => ({ group: "Go to", label: n.label, run: () => router.push(n.href) })),
      ...extra,
      ...(canSeeTickets
        ? VIEWS.map((v) => ({ group: "Views", label: `Show ${v.label.toLowerCase()}`, run: () => router.push(`/dashboard/tickets?view=${v.key}`) }))
        : []),
      ...(tickets ?? []).map((t: Ticket) => ({
        group: "Tickets",
        label: names.has(t.customer_id) ? `${names.get(t.customer_id)} — ${t.subject}` : t.subject,
        hint: t.status.replace(/_/g, " ").toLowerCase(),
        run: () => router.push(`/dashboard/tickets/${t.id}`),
      })),
    ]
    const needle = q.trim().toLowerCase()
    const filtered = needle ? all.filter((c) => `${c.label} ${c.hint ?? ""} ${c.group}`.toLowerCase().includes(needle)) : all
    return filtered.slice(0, 60)
  }, [nav, extra, tickets, customers, canSeeTickets, q, router])

  useEffect(() => setIndex(0), [q])
  useEffect(() => {
    listRef.current?.querySelector(`[data-i="${index}"]`)?.scrollIntoView({ block: "nearest" })
  }, [index])

  if (!open) return null

  const run = (i: number) => {
    const c = items[i]
    onClose()
    c?.run()
  }

  let lastGroup = ""
  return (
    <>
      <div className="fixed inset-0 z-50 bg-ink/20 animate-in fade-in" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Command menu"
        className="fixed left-1/2 top-[14vh] z-[51] w-[min(560px,calc(100vw-32px))] -translate-x-1/2 overflow-hidden rounded-xl border border-line bg-panel shadow-pop animate-in fade-in slide-in-from-bottom-1"
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault()
            setIndex((i) => Math.min(items.length - 1, i + 1))
          } else if (e.key === "ArrowUp") {
            e.preventDefault()
            setIndex((i) => Math.max(0, i - 1))
          } else if (e.key === "Enter") {
            e.preventDefault()
            run(index)
          } else if (e.key === "Escape") {
            onClose()
          }
        }}
      >
        <div className="flex items-center gap-2.5 border-b border-line px-3.5 text-ink-3">
          <Search className="h-4 w-4" />
          <input
            ref={inputRef}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Jump to a page or ticket, or run a command"
            className="h-12 flex-1 bg-transparent text-[15px] text-ink outline-none placeholder:text-ink-3"
            aria-controls="palette-list"
          />
        </div>
        <ul id="palette-list" ref={listRef} role="listbox" className="max-h-[340px] overflow-y-auto p-1.5">
          {items.length === 0 && <li className="p-5 text-center text-ink-3">No matches</li>}
          {items.map((c, i) => {
            const header = c.group !== lastGroup ? (lastGroup = c.group) : null
            return (
              <li key={`${c.group}-${i}`} role="presentation">
                {header && <div className="px-2.5 pb-1 pt-2 text-[11.5px] text-ink-3">{header}</div>}
                <div
                  role="option"
                  data-i={i}
                  aria-selected={i === index}
                  onMouseMove={() => setIndex(i)}
                  onClick={() => run(i)}
                  className={cn("flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2", i === index && "bg-hover")}
                >
                  <span className="truncate">{c.label}</span>
                  {c.hint && <span className="ml-auto flex-none text-xs text-ink-3">{c.hint}</span>}
                </div>
              </li>
            )
          })}
        </ul>
      </div>
    </>
  )
}
