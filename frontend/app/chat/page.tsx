"use client"

import { FormEvent, Suspense, useState } from "react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import useSWR from "swr"
import { ArrowLeft, Loader2 } from "lucide-react"
import { publicApi } from "@/lib/api"
import { errorMessage } from "@/hooks/useToast"
import { useTheme } from "@/lib/theme"
import { Button, Field, Input, Mark } from "@/components/app/ui"

type Branding = { name: string; slug: string; welcome_message: string }

export default function StartChatPage() {
  return (
    <Suspense>
      <StartChat />
    </Suspense>
  )
}

/** /chat?company=<tenant-slug> opens a chat with that business (checklist D-01). */
function StartChat() {
  const router = useRouter()
  const { resolved } = useTheme()
  const slug = useSearchParams().get("company")?.trim() || null
  const branding = useSWR<Branding>(slug ? ["branding", slug] : null, () => publicApi.get(`/api/ai/public/tenants/${encodeURIComponent(slug!)}`).then((r) => r.data))
  const [form, setForm] = useState({ customer_name: "", customer_email: "", order_reference: "", issue_summary: "" })
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [k]: e.target.value }))

  async function createRoom(e: FormEvent) {
    e.preventDefault()
    if (loading) return
    setLoading(true)
    setError("")
    try {
      const { data } = await publicApi.post("/api/ai/public/rooms", {
        customer_name: form.customer_name.trim(),
        customer_email: form.customer_email.trim(),
        order_reference: form.order_reference.trim() || null,
        issue_summary: form.issue_summary.trim() || null,
        ...(slug ? { tenant_slug: slug } : {}),
      })
      if (!data?.room_id) throw new Error("no room id")
      router.push(`/chat/${data.room_id}`)
    } catch (err) {
      const status = (err as { response?: { status?: number } })?.response?.status
      setError(
        status === 402
          ? "This business can't open new chats right now. Please try again later or contact them another way."
          : errorMessage(err, "We couldn't start the chat. Please try again.")
      )
      setLoading(false)
    }
  }

  return (
    <div className="app-ui min-h-[100dvh]" data-theme={resolved}>
      <div className="mx-auto max-w-[440px] px-5 py-6">
        <Link href="/" className="inline-flex items-center gap-1.5 text-[13px] text-ink-3 hover:text-ink">
          <ArrowLeft className="h-3.5 w-3.5" /> Back
        </Link>
        <div className="mt-10 flex items-center gap-2.5">
          <span className="grid h-8 w-8 place-items-center rounded-full bg-ink text-canvas">
            <Mark className="h-4 w-4" />
          </span>
          <span className="font-semibold">{branding.data ? `${branding.data.name} support` : "Support"}</span>
        </div>
        {slug && branding.error && (
          <p role="alert" className="mt-5 rounded-lg bg-crit-soft px-3 py-2 text-[13px] text-crit">
            We couldn&apos;t find that company&apos;s support chat. Check the link you were given.
          </p>
        )}
        <h1 className="mt-5 text-[22px] font-semibold tracking-[-0.02em]">How can we help?</h1>
        <p className="mb-6 mt-1 text-ink-3">
          You&apos;ll get a private chat link that stays open until your issue is resolved. Bookmark it to come back later. Our assistant replies right away, and a person steps in when needed.
        </p>

        <form onSubmit={createRoom} className="space-y-3.5">
          <Field label="Your name">
            <Input required autoComplete="name" value={form.customer_name} onChange={set("customer_name")} />
          </Field>
          <Field label="Email" hint="So we can reach you if you leave the chat.">
            <Input required type="email" autoComplete="email" value={form.customer_email} onChange={set("customer_email")} />
          </Field>
          <Field label="Order or invoice number (optional)">
            <Input value={form.order_reference} onChange={set("order_reference")} />
          </Field>
          <Field label="What's it about? (optional)">
            <Input value={form.issue_summary} onChange={set("issue_summary")} placeholder="e.g. Parcel marked delivered but not received" />
          </Field>
          {error && (
            <p role="alert" className="rounded-lg bg-crit-soft px-3 py-2 text-[13px] text-crit">
              {error}
            </p>
          )}
          <Button type="submit" variant="primary" disabled={loading} className="h-9 w-full text-[13px]">
            {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            {loading ? "Opening chat…" : "Start chat"}
          </Button>
        </form>
      </div>
    </div>
  )
}
