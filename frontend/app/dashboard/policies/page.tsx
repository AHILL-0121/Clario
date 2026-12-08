"use client"
import { useEffect, useState } from "react"
import useSWR from "swr"
import { Check, Loader2 } from "lucide-react"
import { api } from "@/lib/api"
import { errorMessage, toast } from "@/hooks/useToast"
import { Button, Card, CardHead, ErrorBanner, Input, PageHeader, SettingRow, Switch, Textarea } from "@/components/app/ui"

interface Policies {
  tenant_id: string
  escalation_threshold: number
  auto_draft_enabled: boolean
  auto_escalate_enabled: boolean
  max_response_time_hours: number
  welcome_message: string | null
  updated_at: string
}

type Editable = Pick<
  Policies,
  "escalation_threshold" | "auto_draft_enabled" | "auto_escalate_enabled" | "max_response_time_hours" | "welcome_message"
>

/** Same visual as the frustration gauge in the ticket workspace, with the threshold as the dashed marker. */
function ThresholdPreview({ value }: { value: number }) {
  return (
    <div className="w-full">
      <div className="relative h-2 rounded-full bg-sunken">
        <div className="absolute inset-y-0 left-0 rounded-full bg-ink-3/40" style={{ width: `${value * 100}%` }} />
        <div className="absolute inset-y-0 right-0 rounded-r-full bg-crit/25" style={{ left: `${value * 100}%` }} />
        <div className="absolute -bottom-1 -top-1 w-px border-l border-dashed border-crit" style={{ left: `${value * 100}%` }} aria-hidden />
      </div>
      <div className="mt-1.5 flex justify-between text-[11.5px] text-ink-3">
        <span>calm · AI keeps handling</span>
        <span className="text-crit">escalates to a human</span>
      </div>
    </div>
  )
}

export default function PoliciesPage() {
  const { data, error, isLoading, mutate } = useSWR<Policies>("tenant-policies", () => api.get("/api/tenant-admin/policies").then((r) => r.data))
  const [form, setForm] = useState<Editable | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (data && !form) setForm(data)
  }, [data, form])

  const dirty =
    !!form &&
    !!data &&
    (["escalation_threshold", "auto_draft_enabled", "auto_escalate_enabled", "max_response_time_hours", "welcome_message"] as const).some(
      (k) => (form[k] ?? "") !== (data[k] ?? "")
    )

  const set = <K extends keyof Editable>(k: K, v: Editable[K]) => setForm((f) => (f ? { ...f, [k]: v } : f))

  const handleSave = async () => {
    if (!form) return
    setSaving(true)
    try {
      const res = await api.put("/api/tenant-admin/policies", {
        escalation_threshold: form.escalation_threshold,
        auto_draft_enabled: form.auto_draft_enabled,
        auto_escalate_enabled: form.auto_escalate_enabled,
        max_response_time_hours: form.max_response_time_hours,
        welcome_message: form.welcome_message,
      })
      await mutate(res.data, { revalidate: false })
      setForm(res.data)
      toast({ title: "Policies saved", description: "New tickets use these rules right away." })
    } catch (err) {
      toast({ title: "Couldn't save policies", description: errorMessage(err), variant: "destructive" })
    } finally {
      setSaving(false)
    }
  }

  const header = (
    <PageHeader
      title="Policies"
      description="How far Clario can go on its own, when it hands off to a person, and what customers see first."
    />
  )

  if (error && !form) {
    return (
      <>
        {header}
        <ErrorBanner onRetry={() => mutate()}>Couldn&apos;t load policies. {errorMessage(error)}</ErrorBanner>
      </>
    )
  }

  if (isLoading || !form) {
    return (
      <>
        {header}
        <Card className="space-y-4 p-5">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="space-y-2">
              <div className="skeleton h-3 w-1/4" />
              <div className="skeleton h-3 w-2/3" />
            </div>
          ))}
        </Card>
      </>
    )
  }

  return (
    <div className="mx-auto max-w-[820px]">
      {header}

      <Card className="mb-3.5 divide-y divide-line">
        <CardHead title="AI drafting" />
        <SettingRow title="Draft replies for review" description="When a customer writes in, Clario prepares a reply for an agent to send, edit or discard.">
          <Switch label="Draft replies for review" checked={form.auto_draft_enabled} onChange={(v) => set("auto_draft_enabled", v)} />
        </SettingRow>
      </Card>

      <Card className="mb-3.5 divide-y divide-line">
        <CardHead title="Escalation" />
        <SettingRow
          title="Escalate automatically"
          description="When a customer reaches the threshold, move the ticket to Escalated and notify the team. Off: the score is shown but nobody is alerted."
        >
          <Switch label="Escalate automatically" checked={form.auto_escalate_enabled} onChange={(v) => set("auto_escalate_enabled", v)} />
        </SettingRow>
        <SettingRow
          stack
          disabled={!form.auto_escalate_enabled}
          title="Frustration threshold"
          description="Score from 0 (calm) to 1 (furious). Lower means people step in sooner."
        >
          <div className="flex items-center gap-4">
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={form.escalation_threshold}
              onChange={(e) => set("escalation_threshold", parseFloat(e.target.value))}
              className="w-full max-w-[280px] accent-[rgb(var(--c-ink))]"
              aria-label="Frustration threshold"
            />
            <span className="w-10 text-right font-mono text-[13px] tnum">{form.escalation_threshold.toFixed(2)}</span>
          </div>
          <ThresholdPreview value={form.escalation_threshold} />
        </SettingRow>
        <SettingRow title="Response-time target" description="Tickets waiting longer than this without a reply are flagged as overdue.">
          <div className="flex items-center gap-2">
            <Input
              type="number"
              min={1}
              max={168}
              value={form.max_response_time_hours}
              onChange={(e) => set("max_response_time_hours", Math.min(168, Math.max(1, parseInt(e.target.value) || 1)))}
              className="w-20 text-right font-mono tnum"
              aria-label="Response-time target in hours"
            />
            <span className="text-ink-3">hours</span>
          </div>
        </SettingRow>
      </Card>

      <Card className="mb-3.5">
        <CardHead title="Chat welcome message" aside="the first message customers see" />
        <div className="px-4 py-4">
          <Textarea
            rows={3}
            value={form.welcome_message ?? ""}
            onChange={(e) => set("welcome_message", e.target.value)}
            placeholder="Hi! How can we help you today?"
            className="resize-none"
            aria-label="Chat welcome message"
          />
        </div>
      </Card>

      <div className="sticky bottom-0 flex items-center justify-end gap-2.5 bg-gradient-to-b from-transparent via-canvas/90 to-canvas pb-1 pt-4">
        <span className="mr-auto text-xs text-ink-3">
          {dirty ? "Unsaved changes" : data?.updated_at ? `Last saved ${new Date(data.updated_at).toLocaleString()}` : ""}
        </span>
        {dirty && (
          <Button variant="ghost" onClick={() => data && setForm(data)} disabled={saving}>
            Reset
          </Button>
        )}
        <Button variant="primary" onClick={handleSave} disabled={saving || !dirty}>
          {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
          Save policies
        </Button>
      </div>
    </div>
  )
}
