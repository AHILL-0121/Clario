"use client"
import { useCallback, useEffect, useRef, useState } from "react"
import useSWR from "swr"
import { format } from "date-fns"
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts"
import { axisProps, ChartTip, Legend } from "@/components/app/charts"
import { Loader2, RefreshCw } from "lucide-react"
import { analyticsApi, type WeeklyMetric } from "@/lib/api"
import { errorMessage, toast } from "@/hooks/useToast"
import { cn } from "@/lib/utils"
import { Button, Card, CardHead, EmptyState, ErrorBanner, Mark, PageHeader, Tile, Tiles } from "@/components/app/ui"

/** Weekly automation_rate has shipped as both 0–100 and 0–1; normalise to 0–1. */
const frac = (v: number) => (v > 1 ? v / 100 : v)
const pct = (v: number) => `${Math.round(frac(v) * 100)}%`
const weekLabel = (s: string) => {
  const d = new Date(s)
  return isNaN(+d) ? s : format(d, "MMM d")
}

type Row = { week: string; tickets: number; automated: number; team: number; resolved: number; escalations: number; automation: number; churn: number }

function SmallChart({
  title,
  data,
  dataKey,
  kind,
  color,
  fmt,
  domain,
}: {
  title: string
  data: Row[]
  dataKey: keyof Row
  kind: "bar" | "line"
  color: string
  fmt: (v: number) => string
  domain?: [number, number]
}) {
  const latest = data[data.length - 1]?.[dataKey] as number | undefined
  return (
    <Card>
      <CardHead title={title} aside={latest !== undefined && <span className="font-mono tnum">latest {fmt(latest)}</span>} />
      <div className="px-3 pb-2 pt-3">
      <ResponsiveContainer width="100%" height={170}>
        {kind === "bar" ? (
          <BarChart data={data} margin={{ top: 4, right: 4, left: 0, bottom: 0 }} barCategoryGap="28%">
            <CartesianGrid vertical={false} stroke="rgb(var(--c-line))" />
            <XAxis dataKey="week" {...axisProps} axisLine={false} />
            <YAxis {...axisProps} axisLine={false} allowDecimals={false} tickFormatter={(v) => fmt(v)} width={40} />
            <Tooltip cursor={{ fill: "rgb(var(--c-hover))" }} content={<ChartTip labelPrefix="Week of " fmt={fmt} />} />
            <Bar dataKey={dataKey} name={title} fill={color} radius={[4, 4, 0, 0]} maxBarSize={28} />
          </BarChart>
        ) : (
          <LineChart data={data} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke="rgb(var(--c-line))" />
            <XAxis dataKey="week" {...axisProps} axisLine={false} />
            <YAxis {...axisProps} axisLine={false} domain={domain} tickFormatter={(v) => fmt(v)} width={40} />
            <Tooltip cursor={{ stroke: "rgb(var(--c-line-strong))" }} content={<ChartTip labelPrefix="Week of " fmt={fmt} />} />
            <Line
              dataKey={dataKey}
              name={title}
              stroke={color}
              strokeWidth={2}
              dot={{ r: 3, fill: "rgb(var(--c-panel))", stroke: color, strokeWidth: 2 }}
              activeDot={{ r: 4.5, stroke: "rgb(var(--c-panel))", strokeWidth: 2, fill: color }}
              type="monotone"
            />
          </LineChart>
        )}
      </ResponsiveContainer>
      </div>
    </Card>
  )
}

/** Tickets per week, split by who resolved them: Clario on its own vs. your team. */
function VolumeChart({ data }: { data: Row[] }) {
  const latest = data[data.length - 1]
  return (
    <Card>
      <CardHead title="Tickets per week" aside={latest && <span className="font-mono tnum">latest {latest.tickets}</span>} />
      <div className="px-3 pb-2 pt-3">
        <div className="px-1">
          <Legend
            items={[
              { label: "Automated by Clario", color: "rgb(var(--c-ink-2))" },
              { label: "Handled by your team", color: "rgb(var(--c-line-strong))" },
            ]}
          />
        </div>
        <ResponsiveContainer width="100%" height={150}>
          <BarChart data={data} margin={{ top: 4, right: 4, left: 0, bottom: 0 }} barCategoryGap="28%">
            <CartesianGrid vertical={false} stroke="rgb(var(--c-line))" />
            <XAxis dataKey="week" {...axisProps} axisLine={false} />
            <YAxis {...axisProps} axisLine={false} allowDecimals={false} width={40} />
            <Tooltip cursor={{ fill: "rgb(var(--c-hover))" }} content={<ChartTip labelPrefix="Week of " />} />
            <Bar dataKey="automated" name="Automated by Clario" stackId="v" fill="rgb(var(--c-ink-2))" maxBarSize={28} />
            <Bar dataKey="team" name="Handled by your team" stackId="v" fill="rgb(var(--c-line-strong))" radius={[4, 4, 0, 0]} maxBarSize={28} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </Card>
  )
}

/** Week-over-week change. Neutral ink on purpose: red is reserved for upset customers. */
function Delta({ now, prev, fmt }: { now: number; prev?: number; fmt: (v: number) => string }) {
  if (prev === undefined) return null
  const diff = now - prev
  if (Math.abs(diff) < 1e-9) return <span className="text-xs text-ink-3">no change</span>
  return (
    <span className="font-mono text-xs text-ink-3 tnum" title="vs previous week">
      {diff > 0 ? "▲" : "▼"} {fmt(Math.abs(diff))}
    </span>
  )
}

export default function AnalyticsPage() {
  const [generating, setGenerating] = useState(false)
  const [genError, setGenError] = useState<string | null>(null)
  const autoGenTried = useRef(false)

  const { data: weekly, isLoading, error, mutate } = useSWR("weekly-metrics", () => analyticsApi.weekly().then((r) => r.data), {
    refreshInterval: 60_000,
  })

  const handleGenerate = useCallback(
    async (opts: { silent?: boolean } = {}) => {
      setGenerating(true)
      setGenError(null)
      try {
        await analyticsApi.generateWeekly()
        await mutate()
        if (!opts.silent) toast({ title: "Report generated", description: "Last week's numbers are up to date." })
      } catch (err) {
        const msg = errorMessage(err, "The report couldn't be generated.")
        setGenError(msg)
        if (!opts.silent) toast({ title: "Report failed", description: msg, variant: "destructive" })
      } finally {
        setGenerating(false)
      }
    },
    [mutate]
  )

  // First visit with no data: try once, then show the empty state (never spin forever — F-05).
  useEffect(() => {
    if (!isLoading && !error && weekly && weekly.length === 0 && !autoGenTried.current) {
      autoGenTried.current = true
      void handleGenerate({ silent: true })
    }
  }, [isLoading, error, weekly, handleGenerate])

  const newestFirst = (weekly ?? []).slice().sort((a, b) => +new Date(b.week_start) - +new Date(a.week_start))
  const rows: Row[] = newestFirst
    .slice()
    .reverse()
    .map((m: WeeklyMetric) => ({
      week: weekLabel(m.week_start),
      tickets: m.total_tickets,
      automated: Math.round(m.total_tickets * frac(m.automation_rate)),
      team: m.total_tickets - Math.round(m.total_tickets * frac(m.automation_rate)),
      resolved: m.resolved_tickets,
      escalations: m.escalations,
      automation: frac(m.automation_rate),
      churn: m.churn_risk_score,
    }))
  const latest = newestFirst[0]
  const prior = newestFirst[1]

  return (
    <div>
      <PageHeader
        title="Analytics"
        description="Weekly trends across your support volume. Each report covers one Monday–Sunday week."
        actions={
          <Button onClick={() => handleGenerate()} disabled={generating}>
            {generating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
            {generating ? "Generating…" : "Generate report"}
          </Button>
        }
      />

      {error && (
        <div className="mb-4">
          <ErrorBanner onRetry={() => mutate()}>{errorMessage(error, "Couldn't load weekly reports.")}</ErrorBanner>
        </div>
      )}
      {genError && newestFirst.length > 0 && (
        <div className="mb-4">
          <ErrorBanner onRetry={() => handleGenerate()}>{genError}</ErrorBanner>
        </div>
      )}

      {isLoading && (
        <div className="grid gap-3 md:grid-cols-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <Card key={i} className="h-[214px] p-4">
              <div className="skeleton h-3 w-1/3" />
            </Card>
          ))}
        </div>
      )}

      {!isLoading && !error && newestFirst.length === 0 && (
        <Card>
          {generating ? (
            <EmptyState title="Generating your first report…">This usually takes a few seconds.</EmptyState>
          ) : (
            <EmptyState
              title="No reports yet"
              action={
                <Button variant="primary" onClick={() => handleGenerate()}>
                  Generate report
                </Button>
              }
            >
              {genError ? `${genError} ` : ""}Reports summarise a full week of tickets, escalations and automation.
            </EmptyState>
          )}
        </Card>
      )}

      {latest && (
        <>
          {latest.ai_summary && (
            <Card className="mb-3 p-4">
              <div className="mb-2 flex flex-wrap items-center gap-2 text-xs text-ink-3">
                <span className="grid h-5 w-5 place-items-center rounded-full bg-ink text-canvas">
                  <Mark className="h-3 w-3" />
                </span>
                <span className="font-medium text-ink-2">Summary for the week of {weekLabel(latest.week_start)}</span>
                <span>· written by Clario AI</span>
              </div>
              <p className="max-w-[75ch] whitespace-pre-line leading-relaxed text-ink">{latest.ai_summary}</p>
            </Card>
          )}

          <Tiles className="mb-3">
            {[
              { label: "Tickets", v: latest.total_tickets, p: prior?.total_tickets, fmt: (n: number) => String(Math.round(n)) },
              { label: "Automation rate", v: frac(latest.automation_rate), p: prior && frac(prior.automation_rate), fmt: (n: number) => `${Math.round(n * 100)}%` },
              { label: "Resolved", v: latest.resolved_tickets, p: prior?.resolved_tickets, fmt: (n: number) => String(Math.round(n)) },
              { label: "Escalations", v: latest.escalations, p: prior?.escalations, fmt: (n: number) => String(Math.round(n)) },
              { label: "Churn risk", v: latest.churn_risk_score, p: prior?.churn_risk_score, fmt: (n: number) => n.toFixed(2) },
            ].map((s) => (
              <Tile
                key={s.label}
                label={s.label}
                value={s.fmt(s.v)}
                hint={
                  s.p === undefined ? undefined : (
                    <>
                      <Delta now={s.v} prev={s.p} fmt={s.fmt} /> vs previous week
                    </>
                  )
                }
              />
            ))}
          </Tiles>

          <div className="mb-3 grid gap-3 md:grid-cols-2">
            <VolumeChart data={rows} />
            <SmallChart
              title="Automation rate"
              data={rows}
              dataKey="automation"
              kind="line"
              color="rgb(var(--c-ink-2))"
              fmt={(v) => `${Math.round(v * 100)}%`}
              domain={[0, 1]}
            />
            <SmallChart title="Escalations per week" data={rows} dataKey="escalations" kind="bar" color="rgb(var(--c-ink-2))" fmt={(v) => String(Math.round(v))} />
            <SmallChart title="Churn risk" data={rows} dataKey="churn" kind="line" color="rgb(var(--c-ink-2))" fmt={(v) => v.toFixed(2)} domain={[0, 1]} />
          </div>

          <Card className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-[13px]">
              <caption className="sr-only">Weekly metrics</caption>
              <thead>
                <tr className="border-b border-line text-left text-[11.5px] font-medium uppercase tracking-[0.06em] text-ink-3">
                  <th className="px-4 py-2.5 font-medium">Week of</th>
                  <th className="px-4 py-2.5 text-right font-medium">Tickets</th>
                  <th className="px-4 py-2.5 text-right font-medium">Resolved</th>
                  <th className="px-4 py-2.5 text-right font-medium">Escalated</th>
                  <th className="px-4 py-2.5 text-right font-medium">Automation</th>
                  <th className="px-4 py-2.5 text-right font-medium">Churn risk</th>
                </tr>
              </thead>
              <tbody className="font-mono text-xs tnum">
                {newestFirst.map((m) => (
                  <tr key={m.id} className="border-b border-line last:border-0 hover:bg-hover">
                    <td className="px-4 py-2.5 font-sans text-[13px]">{weekLabel(m.week_start)}</td>
                    <td className="px-4 py-2.5 text-right">{m.total_tickets}</td>
                    <td className="px-4 py-2.5 text-right">{m.resolved_tickets}</td>
                    <td className={cn("px-4 py-2.5 text-right", m.escalations > 0 && "text-crit")}>{m.escalations}</td>
                    <td className="px-4 py-2.5 text-right">{pct(m.automation_rate)}</td>
                    <td className="px-4 py-2.5 text-right">{m.churn_risk_score.toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </>
      )}
    </div>
  )
}
