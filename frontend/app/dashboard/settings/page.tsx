"use client"
import { useState } from "react"
import useSWR from "swr"
import { Check, Loader2 } from "lucide-react"
import { subscriptionsApi } from "@/lib/api"
import { useAuthStore } from "@/lib/store"
import { cn } from "@/lib/utils"
import { errorMessage, toast } from "@/hooks/useToast"
import { Button, Card, CardHead, Chip, ErrorBanner, PageHeader } from "@/components/app/ui"

/**
 * Single plan catalogue for the app (checklist F-14). Limits mirror backend
 * settings (BASIC/PRO/PREMIUM_*_LIMIT); 999999 there means unlimited.
 */
const PLANS = [
  { id: "basic", label: "Basic", price: "$29", tickets: "500", agents: "3", ai: "100K" },
  { id: "pro", label: "Pro", price: "$99", tickets: "5,000", agents: "15", ai: "1M" },
  { id: "premium", label: "Premium", price: "$299", tickets: "Unlimited", agents: "Unlimited", ai: "10M" },
] as const

interface Subscription {
  plan: string
  ticket_limit: number
  tickets_used: number
  agent_limit: number
  agents_used: number
}

const fmtLimit = (n: number) => (n >= 999999 ? "∞" : n.toLocaleString())

function Usage({ label, used, limit }: { label: string; used: number; limit: number }) {
  const unlimited = limit >= 999999
  const pct = unlimited || !limit ? 0 : Math.min(100, (used / limit) * 100)
  return (
    <div>
      <div className="flex items-baseline justify-between text-[12.5px]">
        <span className="text-ink-3">{label}</span>
        <span className="font-mono tnum">
          {used.toLocaleString()} <span className="text-ink-3">/ {fmtLimit(limit)}</span>
        </span>
      </div>
      <div className="mt-1.5 h-1.5 rounded-full bg-sunken">
        <div className={cn("h-full rounded-full", pct >= 90 ? "bg-crit" : pct >= 70 ? "bg-warn" : "bg-ink-2")} style={{ width: `${pct}%` }} />
      </div>
    </div>
  )
}

export default function SettingsPage() {
  const role = useAuthStore((s) => s.user?.role)
  const isOwner = role === "owner"
  const [changing, setChanging] = useState<string | null>(null)
  const { data: sub, error, isLoading, mutate } = useSWR<Subscription>("subscription", () => subscriptionsApi.get().then((r) => r.data))

  const changePlan = async (plan: string, label: string) => {
    setChanging(plan)
    try {
      await subscriptionsApi.upgrade(plan)
      await mutate()
      toast({ title: `Plan changed to ${label}` })
    } catch (err) {
      toast({ title: "Plan not changed", description: errorMessage(err), variant: "destructive" })
    } finally {
      setChanging(null)
    }
  }

  const currentIdx = PLANS.findIndex((p) => p.id === sub?.plan)

  return (
    <div className="mx-auto max-w-[960px]">
      <PageHeader title="Settings" description="Your plan, usage and how your workspace is secured." />

      {error ? (
        <div className="mb-3.5">
          <ErrorBanner onRetry={() => mutate()}>Couldn&apos;t load your subscription. {errorMessage(error)}</ErrorBanner>
        </div>
      ) : (
        <Card className="mb-3.5">
          <CardHead
            title="Usage this period"
            aside={sub && <span className="capitalize">{sub.plan} plan</span>}
          />
          <div className="space-y-4 px-4 py-4">
            {isLoading || !sub ? (
              <>
                <div className="skeleton h-3 w-1/3" />
                <div className="skeleton h-2 w-full" />
                <div className="skeleton h-2 w-full" />
              </>
            ) : (
              <>
                <Usage label="Tickets" used={sub.tickets_used} limit={sub.ticket_limit} />
                <Usage label="Agents" used={sub.agents_used} limit={sub.agent_limit} />
              </>
            )}
          </div>
        </Card>
      )}

      <Card className="mb-3.5">
        <CardHead
          title="Plans"
          aside={isOwner ? "Billing isn't connected yet, so plan changes apply immediately." : "Only the workspace owner can change the plan."}
        />
        <div className="grid grid-cols-3 gap-3 p-4 max-md:grid-cols-1">
          {PLANS.map((p, i) => {
            const current = sub?.plan === p.id
            return (
              <div
                key={p.id}
                className={cn(
                  "flex flex-col gap-2.5 rounded-xl border border-line bg-panel p-4",
                  current && "border-ink shadow-[inset_0_0_0_1px_rgb(var(--c-ink))]"
                )}
              >
                <p className="flex items-center gap-2 text-[14px] font-semibold">
                  {p.label}
                  {current && <Chip>Current</Chip>}
                </p>
                <p className="text-[22px] font-semibold tracking-[-0.02em] tnum">
                  {p.price}
                  <span className="text-xs font-normal text-ink-3"> / month</span>
                </p>
                <ul className="flex-1 space-y-1 pl-4 text-[12.5px] text-ink-2 [list-style:disc]">
                  <li>{p.tickets} tickets / month</li>
                  <li>{p.agents === "Unlimited" ? "Unlimited agents" : `${p.agents} agents`}</li>
                  <li>{p.ai} AI tokens</li>
                </ul>
                {current ? (
                  <span className="inline-flex h-[30px] items-center gap-1 text-[12.5px] font-medium text-ok">
                    <Check className="h-3.5 w-3.5" /> Your plan
                  </span>
                ) : isOwner ? (
                  <Button onClick={() => changePlan(p.id, p.label)} disabled={!!changing || !sub}>
                    {changing === p.id && <Loader2 className="h-3 w-3 animate-spin" />}
                    {currentIdx >= 0 && i < currentIdx ? `Downgrade to ${p.label}` : `Upgrade to ${p.label}`}
                  </Button>
                ) : null}
              </div>
            )
          })}
        </div>
      </Card>

      <Card className="divide-y divide-line text-[13px]">
        <CardHead title="Security" />
        {[
          ["Sign-in", "Password (bcrypt) with signed session tokens"],
          ["Tenant isolation", "Enforced in the application layer: every query is scoped to your workspace"],
          ["CRM webhooks", "Signature-checked; requests are rejected until a signing secret is configured"],
        ].map(([k, v]) => (
          <div key={k} className="flex gap-4 px-4 py-3 max-[640px]:flex-col max-[640px]:gap-0.5">
            <span className="w-36 flex-none font-medium text-ink">{k}</span>
            <span className="text-ink-2">{v}</span>
          </div>
        ))}
      </Card>
    </div>
  )
}
