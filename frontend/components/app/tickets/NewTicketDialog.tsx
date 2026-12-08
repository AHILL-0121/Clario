"use client"
import { useEffect, useMemo, useRef, useState } from "react"
import { X } from "lucide-react"
import { customersApi, ticketsApi, type Customer, type Ticket } from "@/lib/api"
import { errorMessage } from "@/hooks/useToast"
import { cn } from "@/lib/utils"
import { Button, Field, Input, Textarea, inputClass } from "@/components/app/ui"
import { CHANNEL } from "./Queue"

/**
 * Log a ticket on a customer's behalf — phone calls, walk-ins, forwarded email (checklist F-09).
 * The first message is sent as the customer's words so the AI drafts a reply and scores it.
 */
export default function NewTicketDialog({
  open,
  onClose,
  customers,
  onCreated,
  canCreateCustomer,
}: {
  open: boolean
  onClose: () => void
  customers: Customer[]
  onCreated: (t: Ticket) => void
  /** Only supervisors can create customers (backend S-10). */
  canCreateCustomer: boolean
}) {
  const [mode, setMode] = useState<"existing" | "new">("existing")
  const [query, setQuery] = useState("")
  const [customerId, setCustomerId] = useState<string | null>(null)
  const [newCustomer, setNewCustomer] = useState({ full_name: "", email: "", phone: "" })
  const [subject, setSubject] = useState("")
  const [channel, setChannel] = useState<Ticket["channel"]>("email")
  const [message, setMessage] = useState("")
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")
  const first = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!open) return
    setMode("existing")
    setQuery("")
    setCustomerId(null)
    setNewCustomer({ full_name: "", email: "", phone: "" })
    setSubject("")
    setChannel("email")
    setMessage("")
    setError("")
    requestAnimationFrame(() => first.current?.focus())
  }, [open])

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase()
    return (q ? customers.filter((c) => `${c.full_name} ${c.email ?? ""} ${c.phone ?? ""}`.toLowerCase().includes(q)) : customers).slice(0, 6)
  }, [customers, query])

  if (!open) return null

  const selected = customers.find((c) => c.id === customerId)
  const canSubmit =
    subject.trim() && message.trim() && (mode === "existing" ? !!customerId : newCustomer.full_name.trim() && (newCustomer.email.trim() || newCustomer.phone.trim()))

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!canSubmit || saving) return
    setSaving(true)
    setError("")
    try {
      let cid = customerId
      if (mode === "new") {
        const { data } = await customersApi.create({
          full_name: newCustomer.full_name.trim(),
          email: newCustomer.email.trim() || null,
          phone: newCustomer.phone.trim() || null,
        })
        cid = data.id
      }
      const { data: ticket } = await ticketsApi.create({ customer_id: cid, subject: subject.trim(), channel, initial_message: message.trim() })
      onCreated(ticket)
    } catch (err) {
      const status = (err as { response?: { status?: number } })?.response?.status
      setError(status === 402 ? "Your plan's ticket limit is reached. The owner can change plans in Settings." : errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <div className="fixed inset-0 z-50 bg-ink/20 animate-in fade-in" onClick={onClose} />
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="new-ticket-title"
        onSubmit={submit}
        onKeyDown={(e) => e.key === "Escape" && onClose()}
        className="fixed left-1/2 top-[8vh] z-[51] flex max-h-[84vh] w-[min(520px,calc(100vw-24px))] -translate-x-1/2 flex-col overflow-hidden rounded-xl border border-line bg-panel shadow-pop animate-in fade-in slide-in-from-bottom-1"
      >
        <div className="flex items-center justify-between border-b border-line px-4 py-3">
          <h2 id="new-ticket-title" className="font-semibold">
            New ticket
          </h2>
          <button type="button" aria-label="Close" onClick={onClose} className="grid h-7 w-7 place-items-center rounded-lg text-ink-2 hover:bg-hover">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 overflow-y-auto px-4 py-4">
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <span className="text-[12.5px] font-medium text-ink-2">Customer</span>
              {canCreateCustomer && <div role="group" className="flex gap-0.5 rounded-md bg-sunken p-0.5 text-xs">
                {(["existing", "new"] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    aria-pressed={mode === m}
                    onClick={() => setMode(m)}
                    className={cn("rounded px-2 py-0.5 text-ink-2", mode === m && "bg-panel font-medium text-ink shadow-[0_0_0_1px_rgb(var(--c-line))]")}
                  >
                    {m === "existing" ? "Existing" : "New customer"}
                  </button>
                ))}
              </div>}
            </div>
            {mode === "existing" ? (
              selected ? (
                <div className="flex items-center justify-between rounded-lg border border-line px-3 py-2">
                  <span>
                    <span className="font-medium">{selected.full_name}</span>
                    <span className="text-ink-3"> · {selected.email ?? selected.phone ?? "no contact"}</span>
                  </span>
                  <Button type="button" size="sm" variant="ghost" onClick={() => setCustomerId(null)}>
                    Change
                  </Button>
                </div>
              ) : (
                <div>
                  <Input ref={first} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by name, email or phone" aria-label="Search customers" />
                  <ul className="mt-1.5 max-h-44 overflow-y-auto rounded-lg border border-line">
                    {matches.length === 0 && (
                      <li className="px-3 py-2 text-ink-3">{canCreateCustomer ? "No match. Switch to “New customer”." : "No match. Ask a manager to add this customer."}</li>
                    )}
                    {matches.map((c) => (
                      <li key={c.id}>
                        <button type="button" onClick={() => setCustomerId(c.id)} className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left hover:bg-hover">
                          <span className="truncate font-medium">{c.full_name}</span>
                          <span className="truncate text-xs text-ink-3">{c.email ?? c.phone}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )
            ) : (
              <div className="grid gap-2 sm:grid-cols-2">
                <Input
                  ref={first}
                  className="sm:col-span-2"
                  placeholder="Full name"
                  aria-label="Full name"
                  value={newCustomer.full_name}
                  onChange={(e) => setNewCustomer((c) => ({ ...c, full_name: e.target.value }))}
                />
                <Input type="email" placeholder="Email" aria-label="Email" value={newCustomer.email} onChange={(e) => setNewCustomer((c) => ({ ...c, email: e.target.value }))} />
                <Input placeholder="Phone" aria-label="Phone" value={newCustomer.phone} onChange={(e) => setNewCustomer((c) => ({ ...c, phone: e.target.value }))} />
                <p className="text-xs text-ink-3 sm:col-span-2">Email or phone is required so the team can reach them.</p>
              </div>
            )}
          </div>

          <Field label="Subject">
            <Input value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="e.g. Parcel marked delivered but not received" />
          </Field>

          <Field label="Channel">
            <select value={channel} onChange={(e) => setChannel(e.target.value as Ticket["channel"])} className={cn(inputClass, "cursor-pointer")}>
              {Object.entries(CHANNEL).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.label}
                </option>
              ))}
            </select>
          </Field>

          <Field label="What the customer said" hint="Recorded as the customer's first message. Clario drafts a reply and scores frustration from it.">
            <Textarea rows={4} value={message} onChange={(e) => setMessage(e.target.value)} />
          </Field>

          {error && (
            <p role="alert" className="rounded-lg bg-crit-soft px-3 py-2 text-[13px] text-crit">
              {error}
            </p>
          )}
        </div>

        <div className="flex justify-end gap-2 border-t border-line px-4 py-3">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={!canSubmit || saving}>
            {saving ? "Creating…" : "Create ticket"}
          </Button>
        </div>
      </form>
    </>
  )
}
