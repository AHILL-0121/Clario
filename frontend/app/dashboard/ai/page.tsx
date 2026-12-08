"use client"
import { useEffect, useRef, useState } from "react"
import { Send } from "lucide-react"
import { aiApi } from "@/lib/api"
import { useAuthStore } from "@/lib/store"
import { cn, sentimentLabel } from "@/lib/utils"
import { errorMessage } from "@/hooks/useToast"
import { Avatar, Button, Mark } from "@/components/app/ui"

interface ChatMsg {
  role: "user" | "ai"
  content: string
  intent?: string
  sentiment?: number
  error?: boolean
}

const SUGGESTIONS = ["My order hasn't arrived yet", "I was charged twice", "Can I change my delivery address?"]

export default function AIPage() {
  const name = useAuthStore((s) => s.user?.full_name) ?? "You"
  const [messages, setMessages] = useState<ChatMsg[]>([])
  const [input, setInput] = useState("")
  const [loading, setLoading] = useState(false)
  const scroller = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    const el = scroller.current
    if (el) el.scrollTop = el.scrollHeight
  }, [messages, loading])

  const send = async (text = input) => {
    const userMsg = text.trim()
    if (!userMsg || loading) return
    setInput("")
    setMessages((m) => [...m, { role: "user", content: userMsg }])
    setLoading(true)
    try {
      const res = await aiApi.chat(userMsg)
      setMessages((m) => [...m, { role: "ai", content: res.data.response, intent: res.data.intent, sentiment: res.data.sentiment }])
    } catch (err) {
      setMessages((m) => [
        ...m,
        { role: "ai", error: true, content: `The AI engine didn't answer. ${errorMessage(err, "Check that Ollama is running on the server.")}` },
      ])
    } finally {
      setLoading(false)
      inputRef.current?.focus()
    }
  }

  return (
    <div className="flex h-[calc(100dvh-48px-56px)] min-h-[420px] flex-col max-[959px]:h-[calc(100dvh-48px-54px-40px)]">
      <div className="mb-4">
        <h1 className="text-[20px] font-semibold tracking-[-0.015em]">AI sandbox</h1>
        <p className="mt-1 text-[13px] text-ink-3">
          Ask what a customer would ask and see how Clario answers, with the intent and sentiment it detects. Nothing here reaches a customer.
        </p>
      </div>

      <div ref={scroller} className="flex-1 overflow-y-auto rounded-xl border border-line bg-panel px-5 py-3 max-[640px]:px-3">
        <div className="mx-auto max-w-[720px]">
          {messages.length === 0 && (
            <div className="py-10 text-center">
              <span className="mx-auto grid h-9 w-9 place-items-center rounded-full bg-ink text-canvas">
                <Mark className="h-[18px] w-[18px]" />
              </span>
              <p className="mt-3 font-medium">Try a customer question</p>
              <div className="mt-3 flex flex-wrap justify-center gap-1.5">
                {SUGGESTIONS.map((s) => (
                  <Button key={s} size="sm" onClick={() => send(s)}>
                    {s}
                  </Button>
                ))}
              </div>
            </div>
          )}
          {messages.map((m, i) => (
            <div key={i} className="grid grid-cols-[28px_1fr] gap-3 py-2.5">
              {m.role === "ai" ? (
                <span className="grid h-7 w-7 place-items-center rounded-full bg-ink text-canvas">
                  <Mark className="h-[15px] w-[15px]" />
                </span>
              ) : (
                <Avatar name={name} className="bg-panel" />
              )}
              <div className="min-w-0">
                <div className="flex flex-wrap items-baseline gap-2">
                  <span className="font-semibold">{m.role === "ai" ? "Clario AI" : "You"}</span>
                  {m.intent && <span className="font-mono text-[11px] text-ink-3">intent · {m.intent}</span>}
                  {m.sentiment !== undefined && (
                    <span className={cn("font-mono text-[11px]", sentimentLabel(m.sentiment).color.replace("font-medium", ""))}>
                      {sentimentLabel(m.sentiment).label.toLowerCase()} {m.sentiment.toFixed(2)}
                    </span>
                  )}
                </div>
                <p className={cn("mt-[3px] max-w-[62ch] whitespace-pre-line break-words", m.error ? "text-crit" : m.role === "ai" ? "text-ink-2" : "text-ink")}>
                  {m.content}
                </p>
              </div>
            </div>
          ))}
          {loading && (
            <div className="grid grid-cols-[28px_1fr] gap-3 py-2.5">
              <span className="grid h-7 w-7 place-items-center rounded-full bg-ink text-canvas">
                <Mark className="h-[15px] w-[15px]" />
              </span>
              <div className="space-y-2 pt-1.5">
                <div className="skeleton h-3 w-3/4" />
                <div className="skeleton h-3 w-1/2" />
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="mt-3 w-full rounded-xl border border-line bg-panel transition-colors focus-within:border-line-strong focus-within:shadow-[0_0_0_3px_rgb(var(--c-hover))]">
        <label className="sr-only" htmlFor="sandbox-input">
          Message
        </label>
        <textarea
          id="sandbox-input"
          ref={inputRef}
          rows={2}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault()
              void send()
            }
          }}
          placeholder="Write as a customer would…"
          className="block max-h-[160px] min-h-[52px] w-full resize-none bg-transparent px-3.5 pt-2.5 leading-relaxed outline-none placeholder:text-ink-3"
        />
        <div className="flex items-center gap-2 pb-2 pl-3.5 pr-2 text-xs text-ink-3">
          <span className="max-[640px]:hidden">
            <kbd>↵</kbd> send · <kbd>Shift ↵</kbd> new line
          </span>
          <span className="flex-1" />
          <Button variant="primary" onClick={() => send()} disabled={!input.trim() || loading}>
            <Send className="h-3.5 w-3.5" /> Send
          </Button>
        </div>
      </div>
    </div>
  )
}
