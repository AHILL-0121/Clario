"use client"
import { forwardRef } from "react"
import Link from "next/link"
import useSWR from "swr"
import { analyticsApi } from "@/lib/api"
import { cn } from "@/lib/utils"

/* ───────────── Button ───────────── */
type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "default" | "primary" | "ghost" | "danger"
  size?: "sm" | "md"
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "default", size = "md", className, ...props },
  ref
) {
  return (
    <button
      ref={ref}
      className={cn(
        "inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border font-medium transition-colors active:translate-y-px disabled:pointer-events-none disabled:opacity-45",
        size === "md" ? "h-[30px] px-3 text-[12.5px]" : "h-[26px] px-2.5 text-xs",
        variant === "default" && "border-line bg-panel text-ink hover:border-line-strong hover:bg-hover",
        variant === "primary" && "border-ink bg-ink text-canvas hover:bg-ink/90",
        variant === "ghost" && "border-transparent bg-transparent text-ink-2 hover:bg-hover hover:text-ink",
        variant === "danger" && "border-line bg-panel text-crit hover:border-crit/40 hover:bg-crit-soft",
        className
      )}
      {...props}
    />
  )
})

/* ───────────── Inputs ───────────── */
export const inputClass =
  "h-[30px] w-full rounded-lg border border-line bg-panel px-2.5 text-[13px] text-ink placeholder:text-ink-3 outline-none transition-colors hover:border-line-strong focus:border-ink-3 focus:ring-[3px] focus:ring-hover"

export const Input = forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(function Input(
  { className, ...props },
  ref
) {
  return <input ref={ref} className={cn(inputClass, className)} {...props} />
})

export const Textarea = forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(
  function Textarea({ className, ...props }, ref) {
    return <textarea ref={ref} className={cn(inputClass, "h-auto py-2 leading-relaxed", className)} {...props} />
  }
)

export function Field({ label, hint, children }: { label: string; hint?: React.ReactNode; children: React.ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="text-[12.5px] font-medium text-ink-2">{label}</span>
      {children}
      {hint && <span className="block text-xs text-ink-3">{hint}</span>}
    </label>
  )
}

/* ───────────── Status ───────────── */
export const STATUS_LABEL: Record<string, string> = {
  OPEN: "Open",
  AI_DRAFTED: "Draft ready",
  WAITING_CUSTOMER: "Waiting on customer",
  ESCALATED: "Escalated",
  CLOSED: "Resolved",
}

export function StatusPill({ status, className }: { status: string; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex h-5 items-center gap-1.5 whitespace-nowrap rounded-full px-2 text-[11.5px] font-medium",
        status === "ESCALATED" && "bg-crit-soft text-crit",
        status === "AI_DRAFTED" && "bg-ai-soft text-ai-ink",
        status === "CLOSED" && "bg-ok-soft text-ok",
        !["ESCALATED", "AI_DRAFTED", "CLOSED"].includes(status) && "bg-sunken text-ink-2",
        className
      )}
    >
      <span
        className={cn(
          "h-[5px] w-[5px] rounded-full",
          status === "WAITING_CUSTOMER" ? "shadow-[inset_0_0_0_1.5px_currentColor]" : "bg-current opacity-80"
        )}
      />
      {STATUS_LABEL[status] ?? status}
    </span>
  )
}

/* ───────────── Frustration ───────────── */
export const ESCALATION_THRESHOLD_DEFAULT = 0.7

/** The tenant's escalation threshold (Policies), shared via the "dashboard" SWR key. */
export function useEscalationThreshold() {
  const { data } = useSWR("dashboard", () => analyticsApi.dashboard().then((r) => r.data), { revalidateOnMount: false })
  const t = (data as { escalation_threshold?: number } | undefined)?.escalation_threshold
  return typeof t === "number" ? t : ESCALATION_THRESHOLD_DEFAULT
}

export function frustrationLevel(v: number, threshold = ESCALATION_THRESHOLD_DEFAULT) {
  // "mid" starts well below the threshold so agents see frustration building.
  return v >= threshold ? "high" : v >= Math.min(0.4, threshold * 0.6) ? "mid" : "low"
}

export function FrustrationMeter({ value, className }: { value: number; className?: string }) {
  const lv = frustrationLevel(value, useEscalationThreshold())
  return (
    <span
      title="Frustration score"
      className={cn(
        "inline-flex items-center gap-1.5 font-mono text-xs tnum",
        lv === "high" ? "text-crit" : lv === "mid" ? "text-warn" : "text-ink-3",
        className
      )}
    >
      <span className="h-1 w-9 overflow-hidden rounded-sm bg-sunken">
        <span
          className={cn("block h-full rounded-sm", lv === "high" ? "bg-crit" : lv === "mid" ? "bg-warn" : "bg-ink-3")}
          style={{ width: `${Math.round(Math.min(1, Math.max(0, value)) * 100)}%` }}
        />
      </span>
      {value.toFixed(2)}
    </span>
  )
}

/* ───────────── Layout helpers ───────────── */
export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string
  description?: React.ReactNode
  actions?: React.ReactNode
}) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <h1 className="text-[20px] font-semibold tracking-[-0.015em] text-ink">{title}</h1>
        {description && <p className="mt-1 max-w-2xl text-[13px] text-ink-3">{description}</p>}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  )
}

export function Card({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("rounded-xl border border-line bg-panel", className)} {...props} />
}

/** Card title row: title on the left, quiet aside on the right, hairline below. */
export function CardHead({ title, aside, children }: { title: React.ReactNode; aside?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="flex min-h-[45px] items-center gap-2.5 border-b border-line px-4 py-2.5">
      <h3 className="text-[13.5px] font-semibold text-ink">{title}</h3>
      {aside && <span className="ml-auto text-xs text-ink-3">{aside}</span>}
      {children}
    </div>
  )
}

/** Row of stat tiles sharing hairline dividers (sampleUI .tiles). */
export function Tiles({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("grid grid-cols-[repeat(auto-fit,minmax(170px,1fr))] overflow-hidden rounded-xl border border-line bg-panel", className)}>
      {children}
    </div>
  )
}

export function Tile({
  label,
  value,
  hint,
  tone,
  href,
}: {
  label: React.ReactNode
  value: React.ReactNode
  hint?: React.ReactNode
  tone?: "crit" | "ai"
  href?: string
}) {
  const body = (
    <>
      <p className="flex items-center gap-1.5 text-xs text-ink-3">{label}</p>
      <p className={cn("mt-1.5 font-mono text-[24px] font-medium leading-tight tracking-[-0.03em] tnum", tone === "crit" ? "text-crit" : tone === "ai" ? "text-ai-ink" : "text-ink")}>
        {value}
      </p>
      {hint && <p className="mt-0.5 text-xs text-ink-3">{hint}</p>}
    </>
  )
  const cls = "block min-w-0 bg-panel px-4 py-3.5 shadow-[1px_0_0_rgb(var(--c-line)),0_1px_0_rgb(var(--c-line))]"
  return href ? (
    <Link href={href} className={cn(cls, "hover:bg-hover")}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  )
}

export function Chip({ tone, className, children }: { tone?: "ok" | "warn" | "crit" | "ai"; className?: string; children: React.ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex h-5 items-center gap-1.5 whitespace-nowrap rounded-full px-2 text-[11.5px] font-medium",
        tone === "ok" ? "bg-ok-soft text-ok" : tone === "warn" ? "bg-warn-soft text-warn" : tone === "crit" ? "bg-crit-soft text-crit" : tone === "ai" ? "bg-ai-soft text-ai-ink" : "bg-sunken text-ink-2",
        className
      )}
    >
      {children}
    </span>
  )
}

export function Switch({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        "relative inline-flex h-5 w-[34px] flex-none items-center rounded-full transition-colors disabled:opacity-45",
        checked ? "bg-ink" : "bg-line-strong"
      )}
    >
      <span className={cn("h-4 w-4 rounded-full bg-panel shadow transition-transform", checked ? "translate-x-4" : "translate-x-0.5")} />
    </button>
  )
}

/** Settings row: title + description on the left, control on the right (stacks on narrow screens). */
export function SettingRow({
  title,
  description,
  children,
  stack,
  disabled,
}: {
  title: string
  description: React.ReactNode
  children: React.ReactNode
  stack?: boolean
  disabled?: boolean
}) {
  return (
    <div
      className={cn(
        "flex gap-6 px-4 py-4",
        stack ? "flex-col gap-3" : "items-center justify-between max-[640px]:flex-col max-[640px]:items-start max-[640px]:gap-3"
      )}
    >
      <div className={cn("min-w-0 flex-1", disabled && "opacity-45")}>
        <p className="text-[13.5px] font-semibold text-ink">{title}</p>
        <p className="mt-0.5 max-w-[60ch] text-[12.5px] text-ink-3">{description}</p>
      </div>
      {children}
    </div>
  )
}

export function SectionLabel({ children, aside }: { children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <h4 className="mb-2.5 flex items-center justify-between text-[11.5px] font-medium uppercase tracking-[0.06em] text-ink-3">
      {children}
      {aside && <span className="normal-case tracking-normal">{aside}</span>}
    </h4>
  )
}

export function EmptyState({ title, children, action }: { title: string; children?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="px-6 py-14 text-center">
      <p className="font-medium text-ink">{title}</p>
      {children && <p className="mx-auto mt-1 max-w-sm text-[13px] text-ink-3">{children}</p>}
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  )
}

export function ErrorBanner({ children, onRetry }: { children: React.ReactNode; onRetry?: () => void }) {
  return (
    <div className="flex items-center gap-3 rounded-lg bg-crit-soft px-3 py-2 text-[13px] text-crit" role="alert">
      <span className="flex-1">{children}</span>
      {onRetry && (
        <Button size="sm" variant="ghost" className="text-crit hover:bg-crit/10 hover:text-crit" onClick={onRetry}>
          Retry
        </Button>
      )}
    </div>
  )
}

export function Avatar({ name, className }: { name: string; className?: string }) {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase()
  return (
    <span
      className={cn(
        "grid h-7 w-7 flex-none place-items-center rounded-full border border-line bg-sunken text-[11px] font-semibold text-ink-2",
        className
      )}
      aria-hidden
    >
      {initials || "?"}
    </span>
  )
}

/** Clario mark: a meridian through a circle. */
export function Mark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={cn("h-5 w-5", className)} fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" aria-hidden>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 3c-3.5 3.2-3.5 14.8 0 18" />
      <path d="M3.5 9.5h9" />
    </svg>
  )
}
