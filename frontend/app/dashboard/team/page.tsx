"use client"
import { useState } from "react"
import useSWR from "swr"
import { ChevronDown, Loader2, Plus } from "lucide-react"
import { api } from "@/lib/api"
import { useAuthStore } from "@/lib/store"
import { errorMessage, toast } from "@/hooks/useToast"
import { cn } from "@/lib/utils"
import { Avatar, Button, Card, CardHead, Chip, EmptyState, ErrorBanner, Field, Input, inputClass, PageHeader } from "@/components/app/ui"

interface TeamMember {
  id: string
  full_name: string
  email: string
  role: string
  is_active: boolean
}

const ROLE_LABEL: Record<string, string> = {
  owner: "Owner",
  tenant_admin: "Admin",
  manager: "Manager",
  agent: "Agent",
}

const EMPTY_FORM = { full_name: "", email: "", password: "", role: "agent" as "agent" | "manager" }

export default function TeamPage() {
  const me = useAuthStore((s) => s.user)
  const { data: members, isLoading, error, mutate } = useSWR("team", () => api.get<TeamMember[]>("/api/tenant-admin/team").then((r) => r.data))

  const [showForm, setShowForm] = useState(false)
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState("")
  const [form, setForm] = useState(EMPTY_FORM)
  const [confirmId, setConfirmId] = useState<string | null>(null)
  const [removingId, setRemovingId] = useState<string | null>(null)

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault()
    if (form.password.length < 8) {
      setFormError("Password must be at least 8 characters.")
      return
    }
    setSaving(true)
    setFormError("")
    try {
      const res = await api.post<TeamMember>("/api/tenant-admin/team", form)
      await mutate((prev) => [...(prev ?? []), res.data], { revalidate: false })
      toast({ title: `${res.data.full_name} added`, description: `They can sign in as ${res.data.email}.` })
      setForm(EMPTY_FORM)
      setShowForm(false)
    } catch (err) {
      setFormError(errorMessage(err, "Couldn't add this member."))
    } finally {
      setSaving(false)
    }
  }

  const handleDeactivate = async (m: TeamMember) => {
    setRemovingId(m.id)
    try {
      await api.delete(`/api/tenant-admin/team/${m.id}`)
      await mutate((prev) => (prev ?? []).map((x) => (x.id === m.id ? { ...x, is_active: false } : x)), { revalidate: false })
      toast({ title: `${m.full_name} deactivated`, description: "They can no longer sign in." })
    } catch (err) {
      toast({ title: "Couldn't deactivate", description: errorMessage(err), variant: "destructive" })
    } finally {
      setRemovingId(null)
      setConfirmId(null)
    }
  }

  const active = (members ?? []).filter((m) => m.is_active).length

  return (
    <div>
      <PageHeader
        title="Team"
        description="People who work your queue. Managers can also share customer links. Visible to owners and admins."
        actions={
          !showForm && (
            <Button variant="primary" onClick={() => setShowForm(true)}>
              <Plus className="h-3.5 w-3.5" /> Add member
            </Button>
          )
        }
      />

      {showForm && (
        <Card className="mb-4 p-4">
          <form onSubmit={handleCreate}>
            <h2 className="mb-3 font-semibold">New team member</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Full name">
                <Input value={form.full_name} onChange={(e) => setForm((f) => ({ ...f, full_name: e.target.value }))} required autoFocus />
              </Field>
              <Field label="Work email">
                <Input type="email" value={form.email} onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))} required />
              </Field>
              <Field label="Temporary password" hint="At least 8 characters. Ask them to change it after first sign-in.">
                <Input
                  type="password"
                  autoComplete="new-password"
                  minLength={8}
                  maxLength={72}
                  value={form.password}
                  onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
                  required
                />
              </Field>
              <Field label="Role">
                <span className="relative block">
                  <select
                    className={cn(inputClass, "cursor-pointer appearance-none pr-8")}
                    value={form.role}
                    onChange={(e) => setForm((f) => ({ ...f, role: e.target.value as "agent" | "manager" }))}
                  >
                    <option value="agent">Agent</option>
                    <option value="manager">Manager</option>
                  </select>
                  <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-3" />
                </span>
              </Field>
            </div>
            {formError && (
              <p className="mt-3 rounded-lg bg-crit-soft px-3 py-2 text-[13px] text-crit" role="alert">
                {formError}
              </p>
            )}
            <div className="mt-4 flex justify-end gap-2">
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  setShowForm(false)
                  setFormError("")
                }}
              >
                Cancel
              </Button>
              <Button type="submit" variant="primary" disabled={saving}>
                {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Add member
              </Button>
            </div>
          </form>
        </Card>
      )}

      {error && (
        <div className="mb-4">
          <ErrorBanner onRetry={() => mutate()}>{errorMessage(error, "Couldn't load your team.")}</ErrorBanner>
        </div>
      )}

      <Card className="overflow-hidden">
        <CardHead title="Members" aside={members && <span className="font-mono tnum">{active} active</span>} />
        <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_110px_220px] gap-4 border-b border-line px-4 py-2.5 text-[11.5px] font-medium uppercase tracking-[0.06em] text-ink-3 max-sm:hidden">
          <span>Member</span>
          <span>Email</span>
          <span>Role</span>
          <span />
        </div>

        {isLoading &&
          Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="flex items-center gap-3 border-b border-line px-4 py-3 last:border-0">
              <div className="skeleton h-7 w-7 rounded-full" />
              <div className="skeleton h-3 w-1/4" />
            </div>
          ))}

        {members?.length === 0 && (
          <EmptyState title="No team members yet">Add an agent to start sharing the queue.</EmptyState>
        )}

        {(members ?? []).map((m) => (
          <div
            key={m.id}
            className={cn(
              "grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_110px_220px] items-center gap-4 border-b border-line px-4 py-2.5 last:border-0 max-sm:grid-cols-[minmax(0,1fr)_auto] max-sm:gap-y-1",
              !m.is_active && "text-ink-3"
            )}
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <Avatar name={m.full_name} className={cn(!m.is_active && "opacity-50")} />
              <span className={cn("truncate font-medium", m.is_active ? "text-ink" : "text-ink-3")}>{m.full_name}</span>
              {m.id === me?.id && <span className="text-xs text-ink-3">(you)</span>}
            </div>
            <span className="truncate font-mono text-xs text-ink-2 max-sm:order-3 max-sm:col-span-2 max-sm:pl-[38px]">{m.email}</span>
            <span className="flex items-center gap-1.5 max-sm:hidden">
              <Chip>{ROLE_LABEL[m.role] ?? m.role}</Chip>
              {!m.is_active && <span className="text-xs">inactive</span>}
            </span>
            <div className="flex justify-end">
              {m.is_active && ["agent", "manager"].includes(m.role) ? (
                confirmId === m.id ? (
                  <span className="flex items-center gap-1">
                    <Button size="sm" variant="danger" onClick={() => handleDeactivate(m)} disabled={removingId === m.id}>
                      {removingId === m.id && <Loader2 className="h-3 w-3 animate-spin" />}
                      Deactivate {m.full_name.split(" ")[0]}
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setConfirmId(null)}>
                      Keep
                    </Button>
                  </span>
                ) : (
                  <Button size="sm" variant="ghost" onClick={() => setConfirmId(m.id)}>
                    Deactivate
                  </Button>
                )
              ) : (
                <span className="text-xs text-ink-3 sm:hidden">{ROLE_LABEL[m.role] ?? m.role}</span>
              )}
            </div>
          </div>
        ))}
      </Card>
    </div>
  )
}
