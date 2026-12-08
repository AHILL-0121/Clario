import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"
import { format, formatDistanceToNow } from "date-fns"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function formatDate(dateStr: string) {
  return format(new Date(dateStr), "MMM d, yyyy")
}

export function timeAgo(dateStr: string) {
  return formatDistanceToNow(new Date(dateStr), { addSuffix: true })
}

/** Compact relative time for dense lists: "now", "4m", "3h", "2d", then "Sep 12". */
export function timeAgoShort(dateStr: string) {
  const d = new Date(dateStr)
  const s = Math.max(0, (Date.now() - d.getTime()) / 1000)
  if (s < 60) return "now"
  if (s < 3600) return `${Math.floor(s / 60)}m`
  if (s < 86400) return `${Math.floor(s / 3600)}h`
  if (s < 7 * 86400) return `${Math.floor(s / 86400)}d`
  return format(d, "MMM d")
}

export function statusColor(status: string) {
  const map: Record<string, string> = {
    OPEN:             "bg-sunken text-ink-2 border-transparent",
    AI_DRAFTED:       "bg-ai-soft text-ai-ink border-transparent",
    WAITING_CUSTOMER: "bg-sunken text-ink-2 border-transparent",
    ESCALATED:        "bg-crit-soft text-crit border-transparent",
    CLOSED:           "bg-ok-soft text-ok border-transparent",
  }
  return map[status] ?? "bg-sunken text-ink-2 border-transparent"
}

export function sentimentLabel(score: number) {
  if (score > 0.3) return { label: "Positive", color: "text-ok font-medium" }
  if (score < -0.3) return { label: "Negative", color: "text-crit font-medium" }
  return { label: "Neutral", color: "text-ink-2 font-medium" }
}

export function frustrationColor(score: number) {
  if (score >= 0.7) return "text-crit font-semibold"
  if (score >= 0.4) return "text-warn font-semibold"
  return "text-ink-3 font-semibold"
}
