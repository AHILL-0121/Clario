import { Mail, MessageSquare, Send, Pencil, BookOpen } from "lucide-react"
import { cn } from "@/lib/utils"
import { Mark } from "@/components/app/ui"

/*
 * Static illustrations of the real workspace, drawn with the same tokens.
 * They show states the product actually produces; the people and text are examples.
 */

type Status = "ESCALATED" | "AI_DRAFTED" | "OPEN" | "WAITING_CUSTOMER"
const LABEL: Record<Status, string> = { ESCALATED: "Escalated", AI_DRAFTED: "Draft ready", OPEN: "Open", WAITING_CUSTOMER: "Waiting on customer" }

export function Pill({ status }: { status: Status }) {
  return (
    <span
      className={cn(
        "inline-flex h-5 items-center gap-1.5 whitespace-nowrap rounded-full px-2 text-[11.5px] font-medium",
        status === "ESCALATED" ? "bg-crit-soft text-crit" : status === "AI_DRAFTED" ? "bg-ai-soft text-ai-ink" : "bg-sunken text-ink-2"
      )}
    >
      <span className={cn("h-[5px] w-[5px] rounded-full", status === "WAITING_CUSTOMER" ? "shadow-[inset_0_0_0_1.5px_currentColor]" : "bg-current opacity-80")} />
      {LABEL[status]}
    </span>
  )
}

function Meter({ v }: { v: number }) {
  const tone = v >= 0.7 ? "crit" : v >= 0.4 ? "warn" : "ink-3"
  return (
    <span className={cn("inline-flex items-center gap-1.5 font-mono text-xs tnum", tone === "crit" ? "text-crit" : tone === "warn" ? "text-warn" : "text-ink-3")}>
      <span className="h-1 w-9 overflow-hidden rounded-sm bg-sunken">
        <span className={cn("block h-full rounded-sm", tone === "crit" ? "bg-crit" : tone === "warn" ? "bg-warn" : "bg-ink-3")} style={{ width: `${v * 100}%` }} />
      </span>
      {v.toFixed(2)}
    </span>
  )
}

const QUEUE: { name: string; subject: string; status: Status; fr: number; age: string; ch: "chat" | "mail" }[] = [
  { name: "Priya Raman", subject: "Cracked plates: wants a refund, not a replacement", status: "ESCALATED", fr: 0.78, age: "4m", ch: "chat" },
  { name: "Arjun Mehta", subject: "Where is order KH-20418?", status: "AI_DRAFTED", fr: 0.22, age: "26m", ch: "chat" },
  { name: "Sneha Kulkarni", subject: "Invoice needs our GSTIN corrected", status: "AI_DRAFTED", fr: 0.1, age: "41m", ch: "mail" },
  { name: "Meera Iyer", subject: "Pricing for 40 gift hampers", status: "OPEN", fr: 0.05, age: "1h", ch: "mail" },
]

export function QueuePreview({ className, rows = 4, selected = 0 }: { className?: string; rows?: number; selected?: number }) {
  return (
    <div className={cn("p-2", className)}>
      {QUEUE.slice(0, rows).map((t, i) => {
        const Icon = t.ch === "chat" ? MessageSquare : Mail
        return (
          <div key={t.name} className={cn("rounded-lg border border-transparent px-3 py-2.5", i === selected && "border-line bg-panel shadow-[0_1px_2px_rgba(0,0,0,.04)]")}>
            <div className="flex items-center gap-2 text-ink-3">
              <Icon className="h-3.5 w-3.5" />
              <span className="flex-1 truncate font-medium text-ink">{t.name}</span>
              <span className="font-mono text-xs">{t.age}</span>
            </div>
            <p className="mb-2 mt-0.5 truncate text-ink-2">{t.subject}</p>
            <div className="flex items-center justify-between">
              <Pill status={t.status} />
              <Meter v={t.fr} />
            </div>
          </div>
        )
      })}
    </div>
  )
}

export function DraftPreview({ className }: { className?: string }) {
  return (
    <div className={cn("rounded-xl border border-dashed border-line-strong bg-panel", className)}>
      <div className="flex flex-wrap items-center gap-2.5 border-b border-dashed border-line px-3.5 py-2.5">
        <span className="rounded bg-ai-soft px-1.5 py-0.5 font-mono text-[10.5px] font-medium tracking-[0.06em] text-ai-ink">DRAFT</span>
        <span className="font-semibold">Suggested reply</span>
        <span className="text-ink-3">not sent · waiting for you</span>
      </div>
      <div className="space-y-2.5 px-3.5 py-3 text-ink">
        <p>Hi Arjun, your brass lamp (KH-20418) reached the courier&apos;s Nagpur hub this morning, so the tracking page is just behind.</p>
        <p>Metro deliveries take 2–4 working days from dispatch, so it should reach you tomorrow. If it doesn&apos;t, reply here and I&apos;ll chase the courier.</p>
      </div>
      <div className="mx-3.5 mb-3 flex items-center gap-2 rounded-lg bg-canvas px-2.5 py-2 text-[12.5px] text-ink-2">
        <BookOpen className="h-3.5 w-3.5 flex-none text-ink-3" />
        Written from your knowledge base article on delivery timelines
      </div>
      <div className="flex flex-wrap items-center gap-1.5 border-t border-dashed border-line px-3.5 py-2.5">
        <span className="inline-flex h-[28px] items-center gap-1.5 rounded-lg bg-ink px-2.5 text-xs font-medium text-canvas">
          <Send className="h-3 w-3" /> Send reply
        </span>
        <span className="inline-flex h-[28px] items-center gap-1.5 rounded-lg border border-line px-2.5 text-xs">
          <Pencil className="h-3 w-3" /> Edit
        </span>
        <span className="ml-auto text-xs text-ink-3">or discard and write your own</span>
      </div>
    </div>
  )
}

/** Frustration per customer message, with the tenant's threshold as the dashed line. */
export function EscalationPreview({ className }: { className?: string }) {
  const values = [0.18, 0.52, 0.78]
  const w = 300, h = 96, px = 10, py = 12, thr = 0.7
  const x = (i: number) => px + (i * (w - 2 * px)) / (values.length - 1)
  const y = (v: number) => py + (1 - v) * (h - 2 * py)
  return (
    <div className={cn("space-y-3", className)}>
      <div className="space-y-2.5">
        {[
          ["My dinner set arrived and 3 plates are cracked.", 0.18],
          ["I don't want a replacement, I want my money back.", 0.52],
          ["I already said that. Is anyone actually reading this?", 0.78],
        ].map(([text, v]) => (
          <div key={text as string} className="grid grid-cols-[1fr_auto] items-start gap-3">
            <p className="text-ink">{text}</p>
            <span className={cn("font-mono text-[11px] tnum", (v as number) >= thr ? "text-crit" : (v as number) >= 0.4 ? "text-warn" : "text-ink-3")}>
              f {(v as number).toFixed(2)}
            </span>
          </div>
        ))}
      </div>
      <svg viewBox={`0 0 ${w} ${h}`} className="block h-auto w-full overflow-visible" role="img" aria-label="Frustration rising across three messages and crossing the 0.70 threshold">
        <line x1="0" x2={w} y1={h - py} y2={h - py} stroke="rgb(var(--c-line))" />
        <line x1="0" x2={w} y1={y(thr)} y2={y(thr)} stroke="rgb(var(--c-crit))" strokeDasharray="3 3" opacity=".6" />
        <text x={0} y={y(thr) - 5} textAnchor="start" fill="rgb(var(--c-crit))" fontSize="10" fontFamily="var(--font-mono)">
          your threshold 0.70
        </text>
        <polyline points={values.map((v, i) => `${x(i)},${y(v)}`).join(" ")} fill="none" stroke="rgb(var(--c-ink-2))" strokeWidth="1.5" strokeLinejoin="round" />
        {values.map((v, i) => (
          <circle key={i} cx={x(i)} cy={y(v)} r={i === values.length - 1 ? 4 : 3} fill={v >= thr ? "rgb(var(--c-crit))" : "rgb(var(--c-panel))"} stroke={v >= thr ? "rgb(var(--c-crit))" : "rgb(var(--c-ink-2))"} strokeWidth="1.5" />
        ))}
      </svg>
      <div className="flex items-center gap-2.5 text-[12.5px] text-crit">
        <span className="h-1.5 w-1.5 flex-none rounded-full bg-current" />
        Frustration 0.78 crossed 0.70 · escalated and your team alerted
        <span className="h-px flex-1 bg-line" />
      </div>
    </div>
  )
}

/** The hero: a compact version of the three-pane workspace. */
export function WorkspacePreview() {
  return (
    <div className="overflow-hidden rounded-2xl border border-line bg-canvas shadow-pop" aria-hidden>
      <div className="flex h-10 items-center gap-2 border-b border-line px-3.5 text-[12.5px]">
        <Mark className="h-4 w-4" />
        <span className="font-semibold">Tickets</span>
        <span className="text-ink-3">/ Kaveri Home</span>
        <span className="ml-auto inline-flex items-center gap-1.5 text-ink-3">
          Escalated <b className="font-mono font-medium text-crit">1</b>
        </span>
      </div>
      <div className="grid grid-cols-[280px_minmax(0,1fr)] max-lg:grid-cols-1">
        <div className="border-r border-line max-lg:hidden">
          <QueuePreview rows={4} selected={1} />
        </div>
        <div className="min-w-0 bg-panel">
          <div className="border-b border-line px-5 py-3">
            <p className="font-semibold">Where is order KH-20418?</p>
            <p className="mt-0.5 text-xs text-ink-3">
              <span className="font-mono">TKT-4817</span> · Web chat · Arjun Mehta
            </p>
          </div>
          <div className="space-y-3 px-5 py-4">
            <div className="grid grid-cols-[28px_1fr] gap-3">
              <span className="grid h-7 w-7 place-items-center rounded-full border border-line bg-sunken text-[11px] font-semibold text-ink-2">AM</span>
              <div>
                <p className="text-[12.5px]">
                  <b className="font-semibold">Arjun Mehta</b> <span className="text-ink-3">09:40</span>{" "}
                  <span className="font-mono text-[11px] text-ink-3">f 0.22</span>
                </p>
                <p className="mt-0.5">Hi, I ordered a brass lamp on the 26th and tracking hasn&apos;t updated in two days. When will it arrive?</p>
              </div>
            </div>
            <DraftPreview className="ml-10 max-sm:ml-0" />
          </div>
        </div>
      </div>
    </div>
  )
}
