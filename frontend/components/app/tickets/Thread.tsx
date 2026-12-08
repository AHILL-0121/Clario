"use client"
import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import { ArrowLeft, Check, ChevronDown, FileText, PanelRight, Pencil, Plus, Send, X } from "lucide-react"
import type { Ticket } from "@/lib/api"
import { cn, timeAgo } from "@/lib/utils"
import { Avatar, Button, EmptyState, ErrorBanner, frustrationLevel, Mark, STATUS_LABEL, useEscalationThreshold } from "@/components/app/ui"
import { CHANNEL } from "./Queue"
import { AGENT_STATUSES } from "@/lib/roles"

export type Message = {
  id: string
  sender: string
  msg_type: string
  content: string
  transcript: string | null
  created_at: string
}

function clock(iso: string) {
  return new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
}

function Paragraphs({ text }: { text: string }) {
  return (
    <>
      {text.split(/\n{2,}/).map((p, i) => (
        <p key={i} className="mb-2 whitespace-pre-line last:mb-0">
          {p}
        </p>
      ))}
    </>
  )
}

function MessageRow({ m, customerName }: { m: Message; customerName: string }) {
  if (m.sender === "system") {
    return (
      <div className="my-2.5 ml-10 flex items-center gap-2.5 text-[12.5px] text-ink-3 after:h-px after:flex-1 after:bg-line max-[959px]:ml-0">
        <span className="h-1.5 w-1.5 flex-none rounded-full bg-current" />
        <span className="max-w-[80%]">
          <span className="sr-only">Internal: </span>
          {m.content}
        </span>
      </div>
    )
  }
  const isAI = m.sender === "ai"
  const isCustomer = m.sender === "customer"
  const who = isCustomer ? customerName : isAI ? "Clario AI" : "Agent"
  return (
    <div className="grid grid-cols-[28px_1fr] gap-3 py-2.5">
      {isAI ? (
        <span className="grid h-7 w-7 place-items-center rounded-full bg-ink text-canvas">
          <Mark className="h-[15px] w-[15px]" />
        </span>
      ) : (
        <Avatar name={who} className={cn(!isCustomer && "bg-panel")} />
      )}
      <div className="min-w-0">
        <div className="flex flex-wrap items-baseline gap-2">
          <span className="font-semibold">{who}</span>
          <time className="text-xs text-ink-3" dateTime={m.created_at} title={new Date(m.created_at).toLocaleString()}>
            {clock(m.created_at)}
          </time>
          {m.msg_type !== "text" && <span className="font-mono text-[11px] text-ink-3">{m.msg_type}</span>}
        </div>
        <div className={cn("mt-[3px] max-w-[62ch] break-words", isCustomer ? "text-ink" : "text-ink-2")}>
          <Paragraphs text={m.content} />
          {m.transcript && m.transcript !== m.content && (
            <p className="mt-1.5 rounded-md bg-sunken px-2.5 py-1.5 text-[12.5px] text-ink-2">
              <span className="font-mono text-[11px] text-ink-3">transcript · </span>
              {m.transcript}
            </p>
          )}
        </div>
      </div>
    </div>
  )
}

type Props = {
  ticket?: Ticket
  messages?: Message[]
  loading: boolean
  error: boolean
  onRetry: () => void
  customerName: string
  onBack: () => void
  onToggleContext: () => void
  onStatus: (status: string) => void
  supervisor: boolean
  canEditKb: boolean
  onSendDraft: (text: string, edited: boolean) => Promise<void>
  onDiscardDraft: () => void
  onSendReply: (text: string) => Promise<void>
  busy: boolean
}

export default function Thread(p: Props) {
  const t = p.ticket
  const [editing, setEditing] = useState(false)
  const [draftText, setDraftText] = useState("")
  const [reply, setReply] = useState("")
  const scroller = useRef<HTMLDivElement>(null)
  const draftRef = useRef<HTMLTextAreaElement>(null)
  const replyRef = useRef<HTMLTextAreaElement>(null)
  const hasDraft = !!t?.ai_draft && t.status !== "CLOSED"
  const threshold = useEscalationThreshold()

  // Reset per ticket; keep an unsent reply only while staying on the same ticket.
  useEffect(() => {
    setEditing(false)
    setReply("")
  }, [t?.id])
  useEffect(() => {
    if (!editing) setDraftText(t?.ai_draft ?? "")
  }, [t?.ai_draft, editing])

  useEffect(() => {
    const el = scroller.current
    if (el) el.scrollTop = el.scrollHeight
  }, [p.messages?.length, t?.id, hasDraft])

  useEffect(() => {
    if (editing) draftRef.current?.focus()
  }, [editing])

  // Workspace shortcuts: E edits the draft, R focuses the reply box, Ctrl+Enter sends the draft.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement
      if (target.closest("[role='dialog']")) return
      const typing = target.closest("input, textarea, select, [contenteditable='true']")
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter" && hasDraft && (!typing || target === draftRef.current)) {
        e.preventDefault()
        void sendDraft()
        return
      }
      if (typing || e.ctrlKey || e.metaKey || e.altKey) return
      if (e.key === "e" && hasDraft) {
        e.preventDefault()
        setEditing(true)
      } else if (e.key === "r") {
        e.preventDefault()
        replyRef.current?.focus()
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  })

  async function sendDraft() {
    const text = (editing ? draftText : t?.ai_draft ?? "").trim()
    if (!text || p.busy) return
    await p.onSendDraft(text, editing && text !== (t?.ai_draft ?? "").trim())
    setEditing(false)
  }

  async function sendReply() {
    const text = reply.trim()
    if (!text || p.busy) return
    try {
      await p.onSendReply(text)
      setReply("")
    } catch {
      // parent surfaced the error; keep the text so nothing is lost (checklist F-07)
    }
  }

  if (!t) {
    return (
      <main aria-label="Conversation" className="flex min-w-0 flex-col items-center justify-center bg-panel max-[959px]:hidden">
        {p.error ? (
          <div className="w-72">
            <ErrorBanner onRetry={p.onRetry}>Couldn&apos;t load this ticket.</ErrorBanner>
          </div>
        ) : p.loading ? (
          <div className="w-72 space-y-2">
            <div className="skeleton h-4 w-3/4" />
            <div className="skeleton h-3 w-1/2" />
          </div>
        ) : (
          <EmptyState title="Pick a conversation">
            Use <kbd>J</kbd> / <kbd>K</kbd> to move through the queue, or <kbd>Ctrl K</kbd> to jump anywhere.
          </EmptyState>
        )}
      </main>
    )
  }

  const ch = CHANNEL[t.channel] ?? CHANNEL.web_chat
  const lv = frustrationLevel(t.frustration_score ?? 0, threshold)
  const firstName = p.customerName.split(" ")[0]

  return (
    <main aria-label="Conversation" className="flex min-h-0 min-w-0 flex-col bg-panel">
      <div className="flex items-start gap-3 border-b border-line py-3.5 pl-6 pr-4 max-[959px]:flex-wrap max-[959px]:px-4 max-[959px]:py-3">
        <button className="-ml-2 hidden h-[30px] w-[30px] place-items-center rounded-lg text-ink-2 hover:bg-hover max-[959px]:grid" aria-label="Back to queue" onClick={p.onBack}>
          <ArrowLeft className="h-4 w-4" />
        </button>
        <div className="min-w-0 flex-1">
          <h1 className="text-base font-semibold leading-snug tracking-[-0.015em]">{t.subject}</h1>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px] text-ink-3">
            <span className="font-mono text-xs" title={t.id}>
              #{t.id.slice(0, 8)}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <ch.icon className="h-3.5 w-3.5" strokeWidth={1.7} />
              {ch.label}
            </span>
            <span>{p.customerName}</span>
            <span>Opened {timeAgo(t.created_at)}</span>
          </div>
        </div>
        <div className="flex items-center gap-1.5 max-[959px]:w-full">
          <label className="relative inline-flex items-center">
            <span className="sr-only">Status</span>
            <select
              value={t.status}
              disabled={p.busy || (t.status === "CLOSED" && !p.supervisor)}
              title={t.status === "CLOSED" && !p.supervisor ? "Only managers can reopen closed tickets" : undefined}
              onChange={(e) => p.onStatus(e.target.value)}
              className="h-[30px] cursor-pointer appearance-none rounded-lg border border-line bg-panel pl-2.5 pr-7 text-[12.5px] font-medium hover:border-line-strong disabled:opacity-50"
            >
              {Object.entries(STATUS_LABEL).map(([k, v]) => (
                <option key={k} value={k} disabled={!p.supervisor && k !== t.status && !AGENT_STATUSES.includes(k)}>
                  {v}
                </option>
              ))}
            </select>
            <ChevronDown className="pointer-events-none absolute right-2 h-3.5 w-3.5 text-ink-3" />
          </label>
          <button
            className="grid h-[30px] w-[30px] place-items-center rounded-lg text-ink-2 hover:bg-hover hover:text-ink max-[959px]:ml-auto"
            aria-label="Customer details"
            title="Customer details"
            onClick={p.onToggleContext}
          >
            <PanelRight className="h-4 w-4" strokeWidth={1.7} />
          </button>
        </div>
      </div>

      <div ref={scroller} className="flex-1 overflow-y-auto px-6 pb-2 pt-5 max-[959px]:px-4">
        <div className="mx-auto max-w-[720px]">
          {!p.messages && !p.error && (
            <div className="space-y-4 py-2">
              {Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="grid grid-cols-[28px_1fr] gap-3">
                  <div className="skeleton h-7 w-7 rounded-full" />
                  <div className="space-y-2">
                    <div className="skeleton h-3 w-1/4" />
                    <div className="skeleton h-3 w-4/5" />
                  </div>
                </div>
              ))}
            </div>
          )}
          {p.messages?.length === 0 && <p className="py-8 text-center text-ink-3">No messages yet.</p>}
          {p.messages?.map((m) => <MessageRow key={m.id} m={m} customerName={p.customerName} />)}

          {/* Only when the customer is waiting on us and there is nothing to review */}
          {!hasDraft && (t.status === "OPEN" || t.status === "ESCALATED") && p.messages?.at(-1)?.sender === "customer" && (
            <div className="mb-1.5 ml-10 mt-3.5 grid grid-cols-[auto_1fr] items-start gap-x-2.5 gap-y-1 rounded-xl border border-line bg-canvas px-3.5 py-3 max-[959px]:ml-0">
              <FileText className="mt-0.5 h-4 w-4 text-ink-3" />
              <b className="font-semibold">No draft for this one</b>
              <p className="col-start-2 text-ink-2">Write the reply yourself. If a draft is still being generated, it will appear here.</p>
              <div className="col-start-2 mt-2 flex flex-wrap gap-1.5">
                {p.canEditKb && (
                  <Link href="/dashboard/kb" className="inline-flex h-[30px] items-center gap-1.5 rounded-lg border border-line bg-panel px-3 text-[12.5px] font-medium hover:bg-hover">
                    <Plus className="h-3.5 w-3.5" /> Add answer to knowledge base
                  </Link>
                )}
                <Button variant="ghost" onClick={() => replyRef.current?.focus()}>
                  Write reply
                </Button>
              </div>
            </div>
          )}

          {hasDraft && (
            <section
              aria-label="AI draft reply"
              className={cn(
                "mb-1.5 ml-10 mt-3.5 rounded-xl border border-dashed border-line-strong bg-panel transition-colors max-[959px]:ml-0",
                editing && "border-solid border-ai"
              )}
            >
              <div className="flex flex-wrap items-center gap-2.5 border-b border-dashed border-line px-3.5 py-2.5">
                <span className="inline-flex items-center gap-2 font-semibold">
                  <span className="rounded bg-ai-soft px-1.5 py-0.5 font-mono text-[10.5px] tracking-[0.06em] text-ai-ink">DRAFT</span>
                  Suggested reply
                </span>
                <span className="text-ink-3">not sent · waiting for you</span>
              </div>
              {editing ? (
                <div className="p-2">
                  <textarea
                    ref={draftRef}
                    value={draftText}
                    onChange={(e) => setDraftText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Escape") {
                        setDraftText(t.ai_draft ?? "")
                        setEditing(false)
                      }
                    }}
                    rows={Math.min(14, Math.max(4, draftText.split("\n").length + 1))}
                    className="w-full resize-y rounded-lg bg-canvas px-3 py-2.5 leading-relaxed outline-none"
                    aria-label="Edit draft"
                  />
                </div>
              ) : (
                <div className="max-w-[66ch] px-3.5 pb-1 pt-3 text-ink">
                  <Paragraphs text={t.ai_draft!} />
                </div>
              )}
              {lv !== "low" && (
                <div className="px-3.5 pb-3 pt-1">
                  <div className={cn("flex items-start gap-2 rounded-lg px-2.5 py-2 text-[12.5px]", lv === "high" ? "bg-crit-soft text-crit" : "bg-warn-soft text-warn")}>
                    <span>
                      <b className="font-semibold">Frustration {(t.frustration_score ?? 0).toFixed(2)}.</b>{" "}
                      {lv === "high"
                        ? `${firstName} is upset. Read the thread before sending, and edit if the draft misses what they asked for.`
                        : `${firstName} is getting impatient. Check that the draft answers their actual question.`}
                    </span>
                  </div>
                </div>
              )}
              <div className="flex flex-wrap items-center gap-1.5 border-t border-dashed border-line px-3.5 py-2.5">
                <Button variant="primary" onClick={sendDraft} disabled={p.busy || !(editing ? draftText.trim() : t.ai_draft)}>
                  <Send className="h-3.5 w-3.5" />
                  {editing ? "Send edited reply" : "Send reply"}
                  <kbd className="!border-canvas/35 !bg-transparent !px-1 !py-0.5 !text-inherit opacity-80 max-[959px]:hidden">Ctrl ↵</kbd>
                </Button>
                {editing ? (
                  <Button
                    onClick={() => {
                      setDraftText(t.ai_draft ?? "")
                      setEditing(false)
                    }}
                  >
                    <X className="h-3.5 w-3.5" /> Cancel edit
                  </Button>
                ) : (
                  <Button onClick={() => setEditing(true)}>
                    <Pencil className="h-3.5 w-3.5" /> Edit
                  </Button>
                )}
                <span className="flex-1" />
                <Button variant="ghost" onClick={p.onDiscardDraft} disabled={p.busy}>
                  <X className="h-3.5 w-3.5" /> Discard
                </Button>
              </div>
            </section>
          )}
        </div>
      </div>

      <div className="px-6 pb-4 pt-2.5 max-[959px]:px-3 max-[959px]:pb-3">
        {t.status === "CLOSED" ? (
          <div className="mx-auto flex max-w-[720px] items-center gap-3 rounded-xl border border-line bg-canvas px-3.5 py-2.5 text-ink-2">
            <Check className="h-4 w-4 text-ok" />
            <span className="flex-1">{p.supervisor ? "Resolved. Reopen the ticket to reply." : "Resolved. Ask a manager to reopen it if the customer needs more help."}</span>
            {p.supervisor && (
              <Button onClick={() => p.onStatus("OPEN")} disabled={p.busy}>
                Reopen
              </Button>
            )}
          </div>
        ) : (
          <div className="mx-auto max-w-[720px] rounded-xl border border-line bg-panel transition-colors focus-within:border-line-strong focus-within:shadow-[0_0_0_3px_rgb(var(--c-hover))]">
            <div className="flex gap-0.5 px-1.5 pt-1.5">
              <span className="inline-flex h-[26px] items-center gap-1.5 rounded-md bg-sunken px-2.5 text-[12.5px] font-medium">
                <ch.icon className="h-3.5 w-3.5" strokeWidth={1.7} /> Reply to {firstName}
              </span>
            </div>
            <label className="sr-only" htmlFor="reply">
              Message
            </label>
            <textarea
              id="reply"
              ref={replyRef}
              value={reply}
              onChange={(e) => setReply(e.target.value)}
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                  e.preventDefault()
                  void sendReply()
                }
              }}
              rows={2}
              placeholder={hasDraft ? "Or write your own reply…" : `Reply to ${firstName}…`}
              className="block max-h-[200px] min-h-[56px] w-full resize-none bg-transparent px-3.5 py-2 leading-relaxed outline-none placeholder:text-ink-3"
            />
            <div className="flex items-center gap-2 pb-2 pl-3.5 pr-2 text-xs text-ink-3">
              <span className="max-[959px]:hidden">
                <kbd>J</kbd> <kbd>K</kbd> move · <kbd>E</kbd> edit draft · <kbd>R</kbd> reply
              </span>
              <span className="flex-1" />
              <Button variant="primary" onClick={sendReply} disabled={!reply.trim() || p.busy}>
                Send
              </Button>
            </div>
          </div>
        )}
      </div>
    </main>
  )
}
