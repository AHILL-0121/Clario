"use client"
import { useEffect, useRef, useState } from "react"
import { onToast, type ToastOptions } from "@/hooks/useToast"
import { cn } from "@/lib/utils"

type Item = ToastOptions & { id: number }

export default function Toaster() {
  const [items, setItems] = useState<Item[]>([])
  const seq = useRef(0)

  useEffect(
    () =>
      onToast((opts) => {
        const id = ++seq.current
        setItems((prev) => [...prev.slice(-2), { ...opts, id }])
        window.setTimeout(() => setItems((prev) => prev.filter((t) => t.id !== id)), opts.action ? 6000 : 4500)
      }),
    []
  )

  const dismiss = (id: number) => setItems((prev) => prev.filter((t) => t.id !== id))

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-5 z-[60] flex flex-col items-center gap-2 px-4" role="status" aria-live="polite">
      {items.map((t) => (
        <div
          key={t.id}
          className={cn(
            "pointer-events-auto flex max-w-md items-center gap-3 rounded-lg py-2 pl-3.5 pr-2 text-[13px] shadow-pop animate-in fade-in slide-in-from-bottom-2",
            t.variant === "destructive" ? "bg-crit text-panel" : "bg-ink text-canvas"
          )}
        >
          <div className="min-w-0 flex-1">
            <p className="font-medium">{t.title}</p>
            {t.description && <p className="opacity-75">{t.description}</p>}
          </div>
          {t.action && (
            <button
              className="h-[26px] rounded-md bg-canvas/15 px-2.5 font-medium hover:bg-canvas/25"
              onClick={() => {
                t.action!.onClick()
                dismiss(t.id)
              }}
            >
              {t.action.label}
            </button>
          )}
          <button aria-label="Dismiss" className="h-[26px] w-[26px] rounded-md opacity-60 hover:opacity-100" onClick={() => dismiss(t.id)}>
            ×
          </button>
        </div>
      ))}
    </div>
  )
}
