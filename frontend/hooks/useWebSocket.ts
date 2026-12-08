"use client"
import { useContext, useEffect, useRef } from "react"
import { RealtimeContext, type WSEvent } from "@/components/app/RealtimeProvider"

/**
 * Subscribe to tenant events on the shared socket owned by <RealtimeProvider>.
 * Returns the connection status so callers can show a live indicator.
 */
export function useWebSocket(onMessage?: (payload: WSEvent) => void) {
  const ctx = useContext(RealtimeContext)
  const ref = useRef(onMessage)
  ref.current = onMessage

  useEffect(() => {
    if (!ctx) return
    return ctx.subscribe((e) => ref.current?.(e))
  }, [ctx])

  return ctx?.status ?? "offline"
}
