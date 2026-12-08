"use client"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import useSWR, { mutate as globalMutate } from "swr"
import useSWRInfinite from "swr/infinite"
import { customersApi, ticketsApi, type Customer, type Ticket } from "@/lib/api"
import { useAuthStore } from "@/lib/store"
import { useWebSocket } from "@/hooks/useWebSocket"
import { errorMessage, toast } from "@/hooks/useToast"
import { cn } from "@/lib/utils"
import { STATUS_LABEL } from "@/components/app/ui"
import { isSupervisor } from "@/lib/roles"
import Queue, { sortQueue, VIEWS, type ViewKey } from "./Queue"
import Thread, { type Message } from "./Thread"
import ContextPanel from "./ContextPanel"
import NewTicketDialog from "./NewTicketDialog"

const PAGE = 100

/**
 * Three-pane agent workspace (plan/sampleUI.html): queue · conversation · customer.
 * Mounted from app/dashboard/tickets/layout.tsx so the queue survives navigation
 * between /dashboard/tickets and /dashboard/tickets/[id].
 */
export default function TicketWorkspace() {
  const router = useRouter()
  const pathname = usePathname()
  const selectedId = pathname.match(/^\/dashboard\/tickets\/([^/]+)/)?.[1]
  const role = useAuthStore((s) => s.user?.role)

  const [view, setView] = useState<ViewKey>("you")
  const [search, setSearch] = useState("")
  const [q, setQ] = useState("")
  const [ctxOpen, setCtxOpen] = useState(false) // drawer below 1280px
  const [ctxCollapsed, setCtxCollapsed] = useState(false) // column at ≥1280px
  const [busy, setBusy] = useState(false)
  const [unseen, setUnseen] = useState<Set<string>>(new Set())
  const [creating, setCreating] = useState(false)
  const listRef = useRef<HTMLDivElement>(null)

  // Deep link from the dashboard tiles and command menu: /dashboard/tickets?view=esc
  const linkedView = useSearchParams().get("view")
  useEffect(() => {
    if (VIEWS.some((x) => x.key === linkedView)) setView(linkedView as ViewKey)
  }, [linkedView])

  useEffect(() => {
    const id = window.setTimeout(() => setQ(search.trim()), 250)
    return () => window.clearTimeout(id)
  }, [search])

  /* ───────────── Data ───────────── */
  const pages = useSWRInfinite(
    (i, prev: Ticket[] | null) => (prev && prev.length < PAGE ? null : ["tickets", q, i]),
    ([, query, i]) => ticketsApi.list({ skip: (i as number) * PAGE, limit: PAGE, ...(query ? { q: query as string } : {}) }).then((r) => r.data),
    { refreshInterval: 15_000, revalidateFirstPage: true }
  )
  const all = useMemo(() => (pages.data ?? []).flat(), [pages.data])
  const lastPage = pages.data?.[pages.data.length - 1]
  const canLoadMore = !!lastPage && lastPage.length === PAGE

  const { data: customers, mutate: mutateCustomers } = useSWR("customers-index", () => customersApi.list({ limit: 500 }).then((r) => r.data))
  const names = useMemo(() => new Map((customers ?? []).map((c: Customer) => [c.id, c.full_name])), [customers])
  const customerName = useCallback((id: string) => names.get(id) ?? "Customer", [names])

  const ticketQ = useSWR(selectedId ? ["ticket", selectedId] : null, () => ticketsApi.get(selectedId!).then((r) => r.data), {
    refreshInterval: 10_000,
    fallbackData: all.find((t) => t.id === selectedId),
  })
  const ticket = ticketQ.data
  const messagesQ = useSWR<Message[]>(selectedId ? ["messages", selectedId] : null, () => ticketsApi.messages(selectedId!).then((r) => r.data), {
    refreshInterval: 8_000,
  })
  const customerQ = useSWR(ticket?.customer_id ? ["customer", ticket.customer_id] : null, () => customersApi.get(ticket!.customer_id).then((r) => r.data))

  /* ───────────── Derived ───────────── */
  const needle = q.toLowerCase()
  const matching = useMemo(
    () => (needle ? all.filter((t) => `${t.subject} ${customerName(t.customer_id)}`.toLowerCase().includes(needle)) : all),
    [all, needle, customerName]
  )
  const counts = useMemo(
    () => Object.fromEntries(VIEWS.map((v) => [v.key, matching.filter((t) => v.match(t.status)).length])) as Record<ViewKey, number>,
    [matching]
  )
  const rows = useMemo(() => matching.filter((t) => VIEWS.find((v) => v.key === view)!.match(t.status)).sort(sortQueue), [matching, view])
  const history = useMemo(
    () => (ticket ? all.filter((t) => t.customer_id === ticket.customer_id && t.id !== ticket.id) : []),
    [all, ticket]
  )

  /* ───────────── Navigation ───────────── */
  const select = useCallback(
    (id: string) => {
      setUnseen((s) => {
        if (!s.has(id)) return s
        const n = new Set(s)
        n.delete(id)
        return n
      })
      router.push(`/dashboard/tickets/${id}`)
    },
    [router]
  )

  // Desktop: open the top ticket of the view when nothing is selected.
  useEffect(() => {
    if (!selectedId && rows.length && window.matchMedia("(min-width: 960px)").matches) {
      router.replace(`/dashboard/tickets/${rows[0].id}`)
    }
  }, [selectedId, rows, router])

  function changeView(next: ViewKey) {
    setView(next)
    if (!window.matchMedia("(min-width: 960px)").matches) return
    const inView = matching.filter((t) => VIEWS.find((v) => v.key === next)!.match(t.status)).sort(sortQueue)
    if (inView.length && !inView.some((t) => t.id === selectedId)) router.replace(`/dashboard/tickets/${inView[0].id}`)
  }

  useEffect(() => {
    listRef.current?.querySelector(`[data-id="${selectedId}"]`)?.scrollIntoView({ block: "nearest" })
  }, [selectedId])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement).closest("input, textarea, select, [contenteditable='true'], [role='dialog']")
      if (typing || e.ctrlKey || e.metaKey || e.altKey) return
      if (e.key !== "j" && e.key !== "k") return
      if (!rows.length) return
      e.preventDefault()
      const i = rows.findIndex((t) => t.id === selectedId)
      const next = rows[Math.max(0, Math.min(rows.length - 1, i < 0 ? 0 : i + (e.key === "j" ? 1 : -1)))]
      if (next) select(next.id)
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [rows, selectedId, select])

  useEffect(() => {
    if (!ctxOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setCtxOpen(false)
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [ctxOpen])

  /* ───────────── Realtime ───────────── */
  useWebSocket((ev) => {
    const id = String(ev.data?.ticket_id ?? "")
    if (ev.event.startsWith("ticket.") || ev.event === "message.new") {
      pages.mutate()
      if (id && id === selectedId) {
        globalMutate(["ticket", id])
        globalMutate(["messages", id])
      } else if (id) {
        setUnseen((s) => new Set(s).add(id))
      }
    }
  })

  /* ───────────── Mutations ───────────── */
  const refresh = useCallback(
    (id: string) => {
      globalMutate(["ticket", id])
      globalMutate(["messages", id])
      globalMutate("dashboard")
      pages.mutate()
    },
    [pages]
  )

  async function setStatus(status: string, opts: { quiet?: boolean } = {}) {
    if (!ticket || status === ticket.status) return
    const prev = ticket.status
    const id = ticket.id
    setBusy(true)
    try {
      await ticketsApi.update(id, { status })
      refresh(id)
      const undoAllowed = supervisor || (status !== "CLOSED" && ["WAITING_CUSTOMER", "ESCALATED", "CLOSED"].includes(prev))
      if (!opts.quiet)
        toast({
          title: `Marked ${STATUS_LABEL[status]?.toLowerCase() ?? status}`,
          action: undoAllowed ? {
            label: "Undo",
            onClick: () => ticketsApi.update(id, { status: prev }).then(() => refresh(id)).catch((err) => toast({ title: "Couldn't undo", description: errorMessage(err), variant: "destructive" })),
          } : undefined,
        })
    } catch (err) {
      // 409 = someone else changed it (backend W-09): show the fresh state.
      refresh(id)
      toast({ title: "Couldn't change status", description: errorMessage(err), variant: "destructive" })
    } finally {
      setBusy(false)
    }
  }

  async function sendDraft(text: string, edited: boolean) {
    if (!ticket) return
    const id = ticket.id
    setBusy(true)
    try {
      await ticketsApi.addMessage(id, { sender: "agent", msg_type: "text", content: text })
    } catch (err) {
      toast({ title: "Reply not sent", description: errorMessage(err), variant: "destructive" })
      setBusy(false)
      throw err
    }
    try {
      await ticketsApi.update(id, { ai_draft: "", ...(ticket.status !== "CLOSED" ? { status: "WAITING_CUSTOMER" } : {}) })
    } catch {
      // Reply is delivered; a stale draft/status is recoverable and refreshes on the next poll.
    }
    refresh(id)
    setBusy(false)
    toast({ title: `Reply sent to ${customerName(ticket.customer_id).split(" ")[0]}`, description: edited ? "Edited AI draft" : "AI draft sent as-is" })
  }

  async function sendReply(text: string) {
    if (!ticket) return
    const id = ticket.id
    setBusy(true)
    try {
      await ticketsApi.addMessage(id, { sender: "agent", msg_type: "text", content: text })
      const patch = {
        ...(ticket.ai_draft ? { ai_draft: "" } : {}),
        ...(ticket.status !== "WAITING_CUSTOMER" ? { status: "WAITING_CUSTOMER" } : {}),
      }
      if (Object.keys(patch).length) await ticketsApi.update(id, patch).catch(() => undefined)
      refresh(id)
      toast({ title: `Reply sent to ${customerName(ticket.customer_id).split(" ")[0]}` })
    } catch (err) {
      toast({ title: "Reply not sent", description: `${errorMessage(err)} Your text is still in the box.`, variant: "destructive" })
      throw err
    } finally {
      setBusy(false)
    }
  }

  async function discardDraft() {
    if (!ticket?.ai_draft) return
    const id = ticket.id
    const draft = ticket.ai_draft
    setBusy(true)
    try {
      await ticketsApi.update(id, { ai_draft: "" })
      refresh(id)
      toast({
        title: "Draft discarded",
        action: { label: "Undo", onClick: () => ticketsApi.update(id, { ai_draft: draft }).then(() => refresh(id)).catch(() => undefined) },
      })
    } catch (err) {
      toast({ title: "Couldn't discard draft", description: errorMessage(err), variant: "destructive" })
    } finally {
      setBusy(false)
    }
  }

  const toggleContext = () => {
    if (window.matchMedia("(min-width: 1280px)").matches) setCtxCollapsed((c) => !c)
    else setCtxOpen((o) => !o)
  }

  const canShare = !!role && ["owner", "manager", "tenant_admin"].includes(role)
  const supervisor = isSupervisor(role)

  return (
    <div
      className={cn(
        "grid h-full min-h-0",
        ctxCollapsed ? "grid-cols-[340px_minmax(0,1fr)]" : "grid-cols-[340px_minmax(0,1fr)_320px]",
        "max-[1279px]:grid-cols-[320px_minmax(0,1fr)] max-[959px]:grid-cols-[minmax(0,1fr)]",
        // Phones: one pane at a time
        selectedId ? "max-[959px]:[&>section]:hidden" : "max-[959px]:[&>main]:hidden"
      )}
    >
      <Queue
        ref={listRef}
        view={view}
        onView={changeView}
        counts={counts}
        search={search}
        onSearch={setSearch}
        rows={rows}
        selectedId={selectedId}
        onSelect={select}
        customerName={customerName}
        loading={!pages.data && !pages.error}
        error={!!pages.error}
        onRetry={() => pages.mutate()}
        canLoadMore={canLoadMore}
        loadingMore={pages.isValidating && pages.size > (pages.data?.length ?? 0)}
        onLoadMore={() => pages.setSize(pages.size + 1)}
        unseen={unseen}
        onNew={() => setCreating(true)}
      />
      <Thread
        ticket={selectedId ? ticket : undefined}
        messages={messagesQ.data}
        loading={!!selectedId && ticketQ.isLoading}
        error={!!ticketQ.error || !!messagesQ.error}
        onRetry={() => selectedId && refresh(selectedId)}
        customerName={ticket ? customerQ.data?.full_name ?? customerName(ticket.customer_id) : "Customer"}
        onBack={() => router.push("/dashboard/tickets")}
        onToggleContext={toggleContext}
        onStatus={(s) => setStatus(s)}
        supervisor={supervisor}
        canEditKb={role === "owner" || role === "tenant_admin"}
        onSendDraft={sendDraft}
        onDiscardDraft={discardDraft}
        onSendReply={sendReply}
        busy={busy}
      />
      {/* ≥1280px: third column. Below: slide-over drawer. */}
      <div
        className={cn(
          "min-h-0",
          ctxCollapsed && "min-[1280px]:hidden",
          "max-[1279px]:fixed max-[1279px]:inset-y-0 max-[1279px]:right-0 max-[1279px]:z-40 max-[1279px]:w-[min(360px,92vw)] max-[1279px]:shadow-pop max-[1279px]:transition-transform max-[1279px]:duration-300",
          ctxOpen ? "max-[1279px]:translate-x-0" : "max-[1279px]:translate-x-full"
        )}
      >
        <ContextPanel
          ticket={selectedId ? ticket : undefined}
          customer={customerQ.data}
          history={history}
          canShare={canShare}
          supervisor={supervisor}
          onClose={() => setCtxOpen(false)}
          onSelect={(id) => {
            setCtxOpen(false)
            select(id)
          }}
          onStatus={(s) => setStatus(s)}
          busy={busy}
        />
      </div>
      <NewTicketDialog
        open={creating}
        onClose={() => setCreating(false)}
        customers={customers ?? []}
        canCreateCustomer={supervisor}
        onCreated={(t) => {
          setCreating(false)
          mutateCustomers()
          pages.mutate()
          setView("you")
          toast({ title: "Ticket created", description: "Clario is drafting a first reply." })
          router.push(`/dashboard/tickets/${t.id}`)
        }}
      />
      {ctxOpen && <div className="fixed inset-0 z-30 bg-ink/20 min-[1280px]:hidden" onClick={() => setCtxOpen(false)} />}
    </div>
  )
}
