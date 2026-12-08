"use client"
import { createContext, useEffect, useRef, useState } from "react"
import { useAuthStore } from "@/lib/store"

export type WSEvent = { event: string; data: Record<string, unknown> }
type Handler = (payload: WSEvent) => void
export type RealtimeStatus = "connecting" | "live" | "offline"

export const RealtimeContext = createContext<{
  subscribe: (h: Handler) => () => void
  status: RealtimeStatus
} | null>(null)

/** Same-origin /ws via nginx by default; the Next dev server can't proxy WebSockets, so dev targets :8000. */
function wsBase() {
  if (process.env.NEXT_PUBLIC_WS_URL) return process.env.NEXT_PUBLIC_WS_URL
  const { protocol, hostname, host, port } = window.location
  const scheme = protocol === "https:" ? "wss:" : "ws:"
  return port === "3000" ? `${scheme}//${hostname}:8000` : `${scheme}//${host}`
}
// Backend closes with 4001 for a bad/expired token; 1008 is the standard policy-violation code.
const AUTH_CLOSE_CODES = new Set([4001, 1008])
const MAX_BACKOFF_MS = 30_000

/** One WebSocket per tab, shared by every subscriber (checklist F-02). */
export default function RealtimeProvider({ children }: { children: React.ReactNode }) {
  const token = useAuthStore((s) => s.token)
  const logout = useAuthStore((s) => s.logout)
  const handlers = useRef(new Set<Handler>())
  const [status, setStatus] = useState<RealtimeStatus>("connecting")

  useEffect(() => {
    if (!token) return
    let ws: WebSocket | null = null
    let ping: ReturnType<typeof setInterval> | undefined
    let retry: ReturnType<typeof setTimeout> | undefined
    let attempt = 0
    let stopped = false

    const connect = () => {
      setStatus("connecting")
      ws = new WebSocket(`${wsBase()}/ws/connect?token=${encodeURIComponent(token)}`)

      ws.onopen = () => {
        attempt = 0
        setStatus("live")
        ping = setInterval(() => ws?.readyState === WebSocket.OPEN && ws.send("ping"), 30_000)
      }
      ws.onmessage = (e) => {
        let parsed: WSEvent
        try {
          parsed = JSON.parse(e.data)
        } catch {
          return // pong
        }
        handlers.current.forEach((h) => h(parsed))
      }
      ws.onclose = (e) => {
        clearInterval(ping)
        setStatus("offline")
        if (stopped) return
        if (AUTH_CLOSE_CODES.has(e.code)) {
          logout()
          window.location.assign("/login?expired=1")
          return
        }
        const delay = Math.min(MAX_BACKOFF_MS, 1000 * 2 ** attempt) + Math.random() * 500
        attempt += 1
        retry = setTimeout(connect, delay)
      }
    }

    connect()
    return () => {
      stopped = true
      clearInterval(ping)
      clearTimeout(retry)
      ws?.close()
    }
  }, [token, logout])

  const subscribe = useRef((h: Handler) => {
    handlers.current.add(h)
    return () => {
      handlers.current.delete(h)
    }
  }).current

  return <RealtimeContext.Provider value={{ subscribe, status }}>{children}</RealtimeContext.Provider>
}
