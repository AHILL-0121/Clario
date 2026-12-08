"use client"
import { useEffect, useRef } from "react"
import { Volume2, VolumeX } from "lucide-react"
import { useTheme } from "@/lib/theme"
import { cn } from "@/lib/utils"
import { Mark } from "@/components/app/ui"
import Toaster from "@/components/app/Toaster"

export type PublicMessage = {
  id: string
  sender: "customer" | "agent" | "ai" | "system" | string
  content: string
  created_at: string
  msg_type?: string
  image?: string
  pending?: boolean
  failed?: boolean
}

/** Customer-facing page frame: light/dark aware, narrow reading column, header slot. */
export function PublicFrame({ header, children }: { header: React.ReactNode; children: React.ReactNode }) {
  const { resolved } = useTheme()
  return (
    <div className="app-ui flex h-[100dvh] flex-col" data-theme={resolved}>
      <header className="border-b border-line bg-canvas">
        <div className="mx-auto flex max-w-[720px] items-center gap-3 px-4 py-3">{header}</div>
      </header>
      {children}
      <Toaster />
    </div>
  )
}

export function BrandBlock({ title, subtitle }: { title: string; subtitle?: React.ReactNode }) {
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <span className="grid h-8 w-8 flex-none place-items-center rounded-full bg-ink text-canvas">
        <Mark className="h-4 w-4" />
      </span>
      <div className="min-w-0">
        <p className="truncate font-semibold leading-tight">{title}</p>
        {subtitle && <p className="truncate text-xs text-ink-3">{subtitle}</p>}
      </div>
    </div>
  )
}

function clock(iso: string) {
  return new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
}

/**
 * Customer's view of a conversation. Staff replies are labelled separately from the
 * AI so customers can tell when a human has joined (checklist F-18).
 */
export function MessageList({
  messages,
  typing,
  speakingId,
  onSpeak,
  onRetry,
  footer,
}: {
  messages: PublicMessage[]
  typing?: boolean
  speakingId?: string | null
  onSpeak?: (m: PublicMessage) => void
  onRetry?: (m: PublicMessage) => void
  footer?: React.ReactNode
}) {
  const bottom = useRef<HTMLDivElement>(null)
  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "end" })
  }, [messages.length, typing])

  return (
    <div className="flex-1 overflow-y-auto">
      <div className="mx-auto max-w-[720px] space-y-4 px-4 py-6">
        {messages
          .filter((m) => m.sender !== "system")
          .map((m) => {
            const mine = m.sender === "customer"
            const human = m.sender === "agent"
            return (
              <div key={m.id} className={cn("flex gap-2.5", mine && "justify-end")}>
                {!mine &&
                  (human ? (
                    <span className="mt-0.5 grid h-7 w-7 flex-none place-items-center rounded-full border border-line bg-panel text-[11px] font-semibold text-ink-2">
                      ST
                    </span>
                  ) : (
                    <span className="mt-0.5 grid h-7 w-7 flex-none place-items-center rounded-full bg-ink text-canvas">
                      <Mark className="h-[14px] w-[14px]" />
                    </span>
                  ))}
                <div className={cn("flex max-w-[82%] flex-col", mine ? "items-end" : "items-start")}>
                  {!mine && (
                    <span className="mb-1 text-xs font-medium text-ink-2">
                      {human ? "Support team" : "Assistant"}
                      {human && <span className="ml-1.5 rounded bg-ok-soft px-1.5 py-px text-[10.5px] text-ok">Human</span>}
                    </span>
                  )}
                  {/* eslint-disable-next-line @next/next/no-img-element -- customer's own data-URL attachment */}
                  {m.image && <img src={m.image} alt="Your attachment" className="mb-1.5 max-h-[200px] max-w-[240px] rounded-lg border border-line object-cover" />}
                  <div
                    className={cn(
                      "whitespace-pre-line break-words leading-relaxed",
                      mine ? "rounded-2xl rounded-br-md bg-ink px-3.5 py-2.5 text-canvas" : "text-ink",
                      m.pending && "opacity-60"
                    )}
                  >
                    {m.content}
                  </div>
                  <div className="mt-1 flex items-center gap-2 px-0.5 text-[11px] text-ink-3">
                    {m.failed ? (
                      <span className="text-crit">
                        Not sent.{" "}
                        {onRetry && (
                          <button className="font-medium underline" onClick={() => onRetry(m)}>
                            Try again
                          </button>
                        )}
                      </span>
                    ) : (
                      <span>{m.pending ? "Sending…" : clock(m.created_at)}</span>
                    )}
                    {!mine && onSpeak && (
                      <button onClick={() => onSpeak(m)} aria-label={speakingId === m.id ? "Stop reading" : "Read aloud"} className="hover:text-ink">
                        {speakingId === m.id ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )
          })}
        {typing && (
          <div className="flex items-center gap-2.5" aria-live="polite">
            <span className="grid h-7 w-7 place-items-center rounded-full bg-ink text-canvas">
              <Mark className="h-[14px] w-[14px]" />
            </span>
            <span className="flex gap-1">
              {[0, 150, 300].map((d) => (
                <span key={d} className="h-1.5 w-1.5 animate-bounce rounded-full bg-ink-3" style={{ animationDelay: `${d}ms` }} />
              ))}
            </span>
            <span className="sr-only">Assistant is typing</span>
          </div>
        )}
        {footer}
        <div ref={bottom} />
      </div>
    </div>
  )
}
