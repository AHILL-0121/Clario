"use client"

import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useParams, useRouter } from "next/navigation"
import { Camera, ImagePlus, LifeBuoy, Loader2, LogOut, Mic, MicOff, Send, X } from "lucide-react"
import { publicApi } from "@/lib/api"
import { errorMessage } from "@/hooks/useToast"
import { Button, StatusPill } from "@/components/app/ui"
import { BrandBlock, MessageList, PublicFrame, type PublicMessage } from "@/components/app/public/PublicConversation"

type RoomStatus = "OPEN" | "AI_DRAFTED" | "WAITING_CUSTOMER" | "ESCALATED" | "CLOSED"

interface RoomMeta {
  room_id: string
  ticket_id: string
  status: RoomStatus
  subject: string
  created_at: string
  is_resolved: boolean
  customer: { name: string; email: string | null }
  // Per-tenant branding (checklist D-01)
  tenant?: { name: string | null; slug: string | null }
}

// Web Speech API has no bundled TS types.
type SpeechRec = any

export default function PublicChatRoomPage() {
  const params = useParams()
  const router = useRouter()
  const roomId = useMemo(() => {
    const p = params?.roomId
    return Array.isArray(p) ? p[0] : (p as string | undefined)
  }, [params])

  const [room, setRoom] = useState<RoomMeta | null>(null)
  const [messages, setMessages] = useState<PublicMessage[]>([])
  const [pending, setPending] = useState<PublicMessage[]>([])
  const [input, setInput] = useState("")
  const [waiting, setWaiting] = useState(false)
  const [booting, setBooting] = useState(true)
  const [handoffLoading, setHandoffLoading] = useState(false)
  const [error, setError] = useState("")
  const [notice, setNotice] = useState("")
  const [image, setImage] = useState<{ data: string; name: string } | null>(null)
  const [listening, setListening] = useState(false)
  const [sttSupported, setSttSupported] = useState(false)
  const [speakingId, setSpeakingId] = useState<string | null>(null)

  const recognitionRef = useRef<SpeechRec>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const cameraRef = useRef<HTMLInputElement>(null)

  const closed = room?.status === "CLOSED"
  const escalated = room?.status === "ESCALATED"

  const fetchRoom = useCallback(async () => {
    if (!roomId) return
    const { data } = await publicApi.get<RoomMeta>(`/api/ai/public/rooms/${roomId}`)
    setRoom(data)
  }, [roomId])

  const fetchMessages = useCallback(async () => {
    if (!roomId) return
    const { data } = await publicApi.get<PublicMessage[]>(`/api/ai/public/rooms/${roomId}/messages`)
    setMessages(data.filter((m) => m.sender !== "system"))
  }, [roomId])

  useEffect(() => {
    if (!roomId) return
    let active = true
    Promise.all([fetchRoom(), fetchMessages()])
      .catch((err) => active && setError(errorMessage(err, "We couldn't open this chat.")))
      .finally(() => active && setBooting(false))
    const timer = window.setInterval(() => {
      fetchRoom().catch(() => undefined)
      fetchMessages().catch(() => undefined)
    }, 5000)
    return () => {
      active = false
      window.clearInterval(timer)
    }
  }, [roomId, fetchRoom, fetchMessages])

  useEffect(() => {
    if (!booting) inputRef.current?.focus()
  }, [booting])

  // Voice input (Chrome/Edge). No auto-"leave" on unload: it fired on every refresh (checklist W-18).
  useEffect(() => {
    const w = window as SpeechRec
    const SR = w.SpeechRecognition ?? w.webkitSpeechRecognition
    if (SR) {
      setSttSupported(true)
      const rec = new SR()
      rec.lang = navigator.language || "en-US"
      rec.interimResults = false
      rec.continuous = false
      rec.onresult = (e: SpeechRec) => {
        const transcript: string = e.results[e.results.length - 1][0].transcript
        setInput((prev) => (prev ? `${prev} ${transcript}` : transcript))
      }
      rec.onerror = () => setListening(false)
      rec.onend = () => setListening(false)
      recognitionRef.current = rec
    }
    return () => {
      try {
        recognitionRef.current?.stop()
        window.speechSynthesis?.cancel()
      } catch {
        // ignore
      }
    }
  }, [])

  function toggleMic() {
    const rec = recognitionRef.current
    if (!rec) return
    if (listening) {
      rec.stop()
      setListening(false)
    } else {
      try {
        rec.start()
        setListening(true)
      } catch {
        setListening(false)
      }
    }
  }

  function speak(m: PublicMessage) {
    if (!window.speechSynthesis) return
    window.speechSynthesis.cancel()
    if (speakingId === m.id) return setSpeakingId(null)
    const utt = new SpeechSynthesisUtterance(m.content)
    utt.onend = () => setSpeakingId(null)
    setSpeakingId(m.id)
    window.speechSynthesis.speak(utt)
  }

  function pickImage(file: File | null) {
    if (!file) return
    if (file.size > 8 * 1024 * 1024) {
      setError("That image is over 8 MB. Try a smaller one.")
      return
    }
    const reader = new FileReader()
    reader.onload = (e) => setImage({ data: e.target?.result as string, name: file.name })
    reader.readAsDataURL(file)
  }

  async function send(e?: FormEvent, retry?: PublicMessage) {
    e?.preventDefault()
    if (!roomId || closed || waiting) return
    const text = (retry?.content ?? input).trim()
    const img = retry ? retry.image : image?.data
    if (!text && !img) return

    if (listening) {
      recognitionRef.current?.stop()
      setListening(false)
    }
    const content = text || "I attached an image."
    // Show the customer's message immediately (checklist W-06).
    const temp: PublicMessage = { id: retry?.id ?? `tmp-${Date.now()}`, sender: "customer", content, image: img, created_at: new Date().toISOString(), pending: true }
    setPending((p) => [...p.filter((m) => m.id !== temp.id), temp])
    if (!retry) {
      setInput("")
      setImage(null)
    }
    setWaiting(true)
    setError("")
    setNotice("")
    try {
      const { data } = await publicApi.post(`/api/ai/public/rooms/${roomId}/chat`, { message: content, image_base64: img || null })
      if (data?.mode === "human_support" || data?.status === "ESCALATED") setNotice(data?.response || data?.message || "A member of the support team will reply here.")
      await Promise.all([fetchRoom(), fetchMessages()])
      setPending((p) => p.filter((m) => m.id !== temp.id))
    } catch (err) {
      setPending((p) => p.map((m) => (m.id === temp.id ? { ...m, pending: false, failed: true } : m)))
      setError(errorMessage(err, "Your message didn't go through."))
    } finally {
      setWaiting(false)
    }
  }

  async function connectHuman() {
    if (!roomId || handoffLoading || closed) return
    setHandoffLoading(true)
    setError("")
    try {
      const { data } = await publicApi.post(`/api/ai/public/rooms/${roomId}/connect-human`)
      setNotice(data?.message || "You're in the queue for a person. They'll reply here.")
      await Promise.all([fetchRoom(), fetchMessages()])
    } catch (err) {
      setError(errorMessage(err, "Couldn't reach the support team. Try again in a moment."))
    } finally {
      setHandoffLoading(false)
    }
  }

  async function leave() {
    if (roomId) await publicApi.post(`/api/ai/public/rooms/${roomId}/leave`, { reason: "manual_exit" }).catch(() => undefined)
    router.push("/")
  }

  const brand = room?.tenant?.name ? `${room.tenant.name} support` : "Support"
  const firstName = room?.customer.name.split(" ")[0]
  const shown: PublicMessage[] = [...messages, ...pending]
  if (!booting && messages.length === 0) {
    shown.unshift({
      id: "greeting",
      sender: "ai",
      content: `Hi${firstName ? ` ${firstName}` : ""}, tell us what's going on and we'll help. If you'd rather talk to a person, use "Talk to a person" above.`,
      created_at: room?.created_at ?? new Date().toISOString(),
    })
  }

  return (
    <PublicFrame
      header={
        <>
          <BrandBlock
            title={brand}
            // Short ticket number instead of the room token, which is the room's only credential (checklist F-10).
            subtitle={room ? `Ticket #${room.ticket_id.slice(0, 8)} · replies from our assistant and team` : "Connecting…"}
          />
          <div className="ml-auto flex items-center gap-1.5">
            {room && (escalated || closed) && <StatusPill status={room.status} />}
            {room && !closed && !escalated && (
              <Button onClick={connectHuman} disabled={handoffLoading} className="max-sm:px-2" aria-label="Talk to a person">
                {handoffLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <LifeBuoy className="h-3.5 w-3.5" />}
                <span className="max-sm:hidden">Talk to a person</span>
              </Button>
            )}
            <Button variant="ghost" onClick={leave} aria-label="Leave chat" className="max-sm:px-2">
              <LogOut className="h-3.5 w-3.5" />
              <span className="max-sm:hidden">Leave</span>
            </Button>
          </div>
        </>
      }
    >
      {(escalated || notice || error) && (
        <div className="mx-auto w-full max-w-[720px] space-y-2 px-4 pt-3">
          {escalated && <p className="rounded-lg bg-sunken px-3 py-2 text-[13px] text-ink-2">A member of the support team has this conversation. Keep this page open, or come back to this link later.</p>}
          {notice && !escalated && <p className="rounded-lg bg-sunken px-3 py-2 text-[13px] text-ink-2">{notice}</p>}
          {error && (
            <p role="alert" className="rounded-lg bg-crit-soft px-3 py-2 text-[13px] text-crit">
              {error}
            </p>
          )}
        </div>
      )}

      {booting ? (
        <div className="flex flex-1 items-center justify-center gap-2 text-ink-3">
          <Loader2 className="h-4 w-4 animate-spin" /> Opening your chat…
        </div>
      ) : (
        <MessageList messages={shown} typing={waiting} speakingId={speakingId} onSpeak={speak} onRetry={(m) => send(undefined, m)} />
      )}

      <div className="border-t border-line bg-canvas">
        <div className="mx-auto max-w-[720px] px-4 py-3">
          {closed ? (
            <p className="py-1 text-ink-2">This conversation is resolved. Thanks for getting in touch.</p>
          ) : (
            <>
              {image && (
                <div className="mb-2 flex items-center gap-2">
                  <div className="relative">
                    {/* eslint-disable-next-line @next/next/no-img-element -- local data-URL preview */}
                    <img src={image.data} alt="" className="h-14 w-14 rounded-lg border border-line object-cover" />
                    <button type="button" onClick={() => setImage(null)} aria-label="Remove image" className="absolute -right-1.5 -top-1.5 grid h-5 w-5 place-items-center rounded-full bg-ink text-canvas">
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                  <span className="max-w-[220px] truncate text-xs text-ink-3">{image.name}</span>
                </div>
              )}
              {listening && <p className="mb-2 text-xs font-medium text-crit">Listening, speak now</p>}
              <form onSubmit={send} className="flex items-end gap-1 rounded-xl border border-line bg-panel p-1.5 focus-within:border-line-strong">
                <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => pickImage(e.target.files?.[0] ?? null)} />
                <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => pickImage(e.target.files?.[0] ?? null)} />
                <button type="button" onClick={() => fileRef.current?.click()} aria-label="Attach image" className="grid h-9 w-9 flex-none place-items-center rounded-lg text-ink-3 hover:bg-hover hover:text-ink">
                  <ImagePlus className="h-4 w-4" />
                </button>
                <button type="button" onClick={() => cameraRef.current?.click()} aria-label="Take photo" className="grid h-9 w-9 flex-none place-items-center rounded-lg text-ink-3 hover:bg-hover hover:text-ink sm:hidden">
                  <Camera className="h-4 w-4" />
                </button>
                <label htmlFor="chat-input" className="sr-only">
                  Your message
                </label>
                <textarea
                  id="chat-input"
                  ref={inputRef}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault()
                      void send()
                    }
                  }}
                  rows={1}
                  placeholder={listening ? "Listening…" : "Write a message…"}
                  className="max-h-40 min-h-[36px] min-w-0 flex-1 resize-none bg-transparent px-1.5 py-2 leading-relaxed outline-none placeholder:text-ink-3"
                />
                {sttSupported && (
                  <button
                    type="button"
                    onClick={toggleMic}
                    aria-label={listening ? "Stop voice input" : "Speak your message"}
                    className={`grid h-9 w-9 flex-none place-items-center rounded-lg ${listening ? "bg-crit-soft text-crit" : "text-ink-3 hover:bg-hover hover:text-ink"}`}
                  >
                    {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                  </button>
                )}
                <Button type="submit" variant="primary" disabled={(!input.trim() && !image) || waiting} className="h-9 w-9 px-0" aria-label="Send">
                  {waiting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                </Button>
              </form>
            </>
          )}
        </div>
      </div>
    </PublicFrame>
  )
}
