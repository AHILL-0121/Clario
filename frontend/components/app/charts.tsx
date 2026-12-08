"use client"

/**
 * Recharts conventions for the workspace (plan/sampleUI.html): neutral ink marks,
 * recessive grid and axes, one shared tooltip. Colour is never the only identity —
 * multi-series charts also get a <Legend>.
 */
export const axisProps = {
  stroke: "rgb(var(--c-line-strong))",
  tick: { fontSize: 11, fill: "rgb(var(--c-ink-3))" },
  tickLine: false,
}

type TipPayload = { name?: string; value: number; color?: string; payload?: Record<string, unknown> }

export function ChartTip({
  active,
  payload,
  label,
  labelKey,
  labelPrefix = "",
  fmt = (v: number) => String(Math.round(v)),
}: {
  active?: boolean
  payload?: TipPayload[]
  label?: string
  labelKey?: string
  labelPrefix?: string
  fmt?: (v: number) => string
}) {
  if (!active || !payload?.length) return null
  const title = labelKey ? String(payload[0].payload?.[labelKey] ?? label) : label
  return (
    <div className="rounded-md bg-ink px-2.5 py-1.5 text-xs text-canvas shadow-pop">
      <p className="font-medium">
        {labelPrefix}
        {title}
      </p>
      {payload.map((p) => (
        <p key={p.name} className="mt-0.5 flex items-center gap-1.5">
          {payload.length > 1 && <i className="h-2 w-2 rounded-sm" style={{ background: p.color }} />}
          {payload.length > 1 && <span className="opacity-75">{p.name}</span>}
          <span className="font-mono tnum">{fmt(p.value)}</span>
        </p>
      ))}
    </div>
  )
}

export function Legend({ items }: { items: { label: string; color: string }[] }) {
  return (
    <div className="mb-2 flex flex-wrap gap-3.5 text-xs text-ink-2">
      {items.map((i) => (
        <span key={i.label} className="inline-flex items-center gap-1.5">
          <i className="h-2.5 w-2.5 rounded-[3px]" style={{ background: i.color }} />
          {i.label}
        </span>
      ))}
    </div>
  )
}
