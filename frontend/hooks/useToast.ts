"use client"

// Tiny event-emitter toast API. <Toaster /> (components/app/Toaster.tsx) subscribes and renders.

export type ToastOptions = {
  title: string
  description?: string
  variant?: "default" | "destructive"
  action?: { label: string; onClick: () => void }
}

const listeners: Array<(opts: ToastOptions) => void> = []

export function toast(opts: ToastOptions) {
  listeners.forEach((l) => l(opts))
}

export function onToast(fn: (opts: ToastOptions) => void) {
  listeners.push(fn)
  return () => {
    const idx = listeners.indexOf(fn)
    if (idx > -1) listeners.splice(idx, 1)
  }
}

/** Best-effort message from an axios/fetch error for user-facing toasts. */
export function errorMessage(err: unknown, fallback = "Something went wrong. Please try again.") {
  const e = err as { response?: { status?: number; data?: { detail?: unknown } }; message?: string }
  const detail = e?.response?.data?.detail
  if (typeof detail === "string") return detail
  // FastAPI 422: [{ loc, msg, ... }]
  if (Array.isArray(detail) && detail[0]?.msg) {
    const field = Array.isArray(detail[0].loc) ? detail[0].loc[detail[0].loc.length - 1] : ""
    return `${field ? `${String(field).replace(/_/g, " ")}: ` : ""}${String(detail[0].msg).replace(/^Value error, /, "")}`
  }
  if (!e?.response && e?.message === "Network Error") return "Can't reach the server. Check your connection."
  if (e?.response?.status === 403) return "You don't have permission to do that."
  if (e?.response?.status === 429) return "Too many requests. Wait a moment and try again."
  return fallback
}
