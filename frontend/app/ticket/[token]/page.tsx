"use client"

import { useState } from "react"
import { useParams } from "next/navigation"
import useSWR from "swr"
import { Check } from "lucide-react"
import { publicApi } from "@/lib/api"
import { errorMessage, toast } from "@/hooks/useToast"
import { Button, StatusPill } from "@/components/app/ui"
import { BrandBlock, MessageList, PublicFrame, type PublicMessage } from "@/components/app/public/PublicConversation"

// Backend returns PublicTicketOut (id, subject, status, channel, created_at) — no internal fields (S-02).
type PublicTicket = { id: string; subject: string; status: string; channel: string; created_at: string }

export default function PublicTicketPage() {
  const { token } = useParams<{ token: string }>()
  const [reply, setReply] = useState("")
  const [pending, setPending] = useState<PublicMessage[]>([])

  const ticketQ = useSWR<PublicTicket>(token ? ["public-ticket", token] : null, () => publicApi.get(`/api/tickets/shared/${token}`).then((r) => r.data), {
    refreshInterval: 10_000,
  })
  const msgsQ = useSWR<PublicMessage[]>(
    token ? ["public-messages", token] : null,
    () => publicApi.get(`/api/tickets/shared/${token}/messages`).then((r) => r.data),
    { refreshInterval: 5_000 }
  )

  async function send(text: string, retryOf?: string) {
    const temp: PublicMessage = { id: retryOf ?? `tmp-${Date.now()}`, sender: "customer", content: text, created_at: new Date().toISOString(), pending: true }
    setPending((p) => [...p.filter((m) => m.id !== temp.id), temp])
    setReply("")
    try {
      await publicApi.post(`/api/tickets/shared/${token}/messages`, { content: text, msg_type: "text" })
      await msgsQ.mutate()
      setPending((p) => p.filter((m) => m.id !== temp.id))
    } catch (err) {
      setPending((p) => p.map((m) => (m.id === temp.id ? { ...m, pending: false, failed: true } : m)))
      toast({ title: "Message not sent", description: errorMessage(err), variant: "destructive" })
    }
  }

  const t = ticketQ.data

  if (ticketQ.error) {
    return (
      <PublicFrame header={<BrandBlock title="Support" />}>
        <div className="mx-auto max-w-sm px-6 py-20 text-center">
          <h1 className="text-[17px] font-semibold">This link doesn&apos;t work</h1>
          <p className="mt-1.5 text-ink-3">It may have been mistyped or the conversation was removed. Check the link you were sent, or start a new chat.</p>
          <a
            href="/chat"
            className="mt-5 inline-flex h-[30px] items-center rounded-lg border border-line bg-panel px-3 text-[12.5px] font-medium hover:border-line-strong hover:bg-hover"
          >
            Start a new chat
          </a>
        </div>
      </PublicFrame>
    )
  }

  return (
    <PublicFrame
      header={
        <>
          <BrandBlock title={t?.subject ?? "Loading your conversation…"} subtitle={t ? `Ticket #${t.id.slice(0, 8)}` : undefined} />
          {t && <StatusPill status={t.status} className="ml-auto" />}
        </>
      }
    >
      {t?.status === "ESCALATED" && (
        <div className="mx-auto w-full max-w-[720px] px-4 pt-3">
          <p className="rounded-lg bg-sunken px-3 py-2 text-[13px] text-ink-2">A member of our support team is looking at this now. You can keep adding details below.</p>
        </div>
      )}

      {!msgsQ.data && !msgsQ.error ? (
        <div className="mx-auto w-full max-w-[720px] space-y-3 px-4 py-6">
          <div className="skeleton h-4 w-2/3" />
          <div className="skeleton ml-auto h-8 w-1/2" />
          <div className="skeleton h-4 w-3/5" />
        </div>
      ) : (
        <MessageList messages={[...(msgsQ.data ?? []), ...pending]} onRetry={(m) => send(m.content, m.id)} />
      )}

      <div className="border-t border-line bg-canvas">
        <div className="mx-auto max-w-[720px] px-4 py-3">
          {t?.status === "CLOSED" ? (
            <p className="flex items-center gap-2 py-1 text-ink-2">
              <Check className="h-4 w-4 text-ok" /> This conversation is resolved. Thanks for getting in touch.
            </p>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                if (reply.trim()) void send(reply.trim())
              }}
              className="flex items-end gap-2 rounded-xl border border-line bg-panel p-1.5 focus-within:border-line-strong"
            >
              <label htmlFor="msg" className="sr-only">
                Your message
              </label>
              <textarea
                id="msg"
                value={reply}
                onChange={(e) => setReply(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault()
                    if (reply.trim()) void send(reply.trim())
                  }
                }}
                rows={1}
                placeholder="Write a message…"
                className="max-h-40 min-h-[36px] flex-1 resize-none bg-transparent px-2 py-2 leading-relaxed outline-none placeholder:text-ink-3"
              />
              <Button type="submit" variant="primary" disabled={!reply.trim()} className="h-9">
                Send
              </Button>
            </form>
          )}
        </div>
      </div>
    </PublicFrame>
  )
}
