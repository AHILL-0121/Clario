"use client"
import { Suspense, useState } from "react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { ArrowLeft, Loader2, Send } from "lucide-react"
import { authApi } from "@/lib/api"
import { useAuthStore } from "@/lib/store"
import { useTheme } from "@/lib/theme"
import { errorMessage } from "@/hooks/useToast"
import { cn } from "@/lib/utils"
import { Button, Field, Input, Mark } from "@/components/app/ui"

/** Honest product preview: what an agent actually does in Clario — review an AI draft. */
function DraftPreview() {
  return (
    <div className="w-full max-w-[400px] rounded-xl border border-dashed border-line-strong bg-panel text-[13px] shadow-pop">
      <div className="flex items-center gap-2.5 border-b border-dashed border-line px-3.5 py-2.5">
        <span className="rounded bg-ai-soft px-1.5 py-0.5 font-mono text-[10.5px] tracking-[0.06em] text-ai-ink">DRAFT</span>
        <span className="font-semibold">Suggested reply</span>
        <span className="ml-auto text-xs text-ink-3">not sent</span>
      </div>
      <p className="px-3.5 py-3 text-ink-2">
        Hi Arjun, your order reached the Nagpur hub at 6:40 this morning, so tracking is just behind. It&apos;s out for delivery tomorrow between 11 am
        and 5 pm.
      </p>
      <div className="flex items-center gap-1.5 border-t border-dashed border-line px-3.5 py-2.5">
        <span className="inline-flex h-[26px] items-center gap-1.5 rounded-lg bg-ink px-2.5 text-xs font-medium text-canvas">
          <Send className="h-3 w-3" /> Send reply
        </span>
        <span className="inline-flex h-[26px] items-center rounded-lg border border-line px-2.5 text-xs">Edit</span>
      </div>
    </div>
  )
}

function LoginForm() {
  const router = useRouter()
  const params = useSearchParams()
  const { setToken, setUser } = useAuthStore()
  const [isRegister, setIsRegister] = useState(params.get("mode") === "register")
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  const [form, setForm] = useState({ email: "", password: "", full_name: "", tenant_name: "" })
  const expired = params.get("expired") === "1"

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [k]: e.target.value }))

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setError("")
    try {
      const res = isRegister ? await authApi.register(form) : await authApi.login(form.email, form.password)
      setToken(res.data.access_token)
      const meRes = await authApi.me()
      setUser(meRes.data)
      router.push(meRes.data.role === "admin" ? "/admin" : "/dashboard")
    } catch (err) {
      const status = (err as { response?: { status?: number } })?.response?.status
      setError(status === 401 ? "That email and password don't match." : errorMessage(err))
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="w-full max-w-[360px]">
      <div className="mb-8 flex items-center gap-2.5">
        <Mark className="h-6 w-6" />
        <span className="text-[17px] font-semibold tracking-[-0.01em]">Clario</span>
      </div>

      <h1 className="text-[22px] font-semibold tracking-[-0.02em]">{isRegister ? "Create your workspace" : "Sign in"}</h1>
      <p className="mb-6 mt-1 text-ink-3">
        {isRegister ? "One workspace per company. You'll be the owner." : "Welcome back. Your queue is waiting."}
      </p>

      {expired && !error && (
        <p className="mb-4 rounded-lg bg-warn-soft px-3 py-2 text-[13px] text-warn" role="status">
          Your session expired. Sign in again to pick up where you left off.
        </p>
      )}

      <form onSubmit={handleSubmit} className="space-y-3.5">
        {isRegister && (
          <>
            <Field label="Your name">
              <Input autoComplete="name" value={form.full_name} onChange={set("full_name")} required />
            </Field>
            <Field label="Company">
              <Input autoComplete="organization" value={form.tenant_name} onChange={set("tenant_name")} required />
            </Field>
          </>
        )}
        <Field label="Work email">
          <Input type="email" autoComplete="email" value={form.email} onChange={set("email")} required />
        </Field>
        <Field label="Password" hint={isRegister ? "At least 8 characters." : undefined}>
          <Input
            type="password"
            autoComplete={isRegister ? "new-password" : "current-password"}
            minLength={isRegister ? 8 : undefined}
            maxLength={72}
            value={form.password}
            onChange={set("password")}
            required
          />
        </Field>

        {error && (
          <p className="rounded-lg bg-crit-soft px-3 py-2 text-[13px] text-crit" role="alert">
            {error}
          </p>
        )}

        <Button type="submit" variant="primary" disabled={loading} className="h-9 w-full text-[13px]">
          {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          {isRegister ? "Create workspace" : "Sign in"}
        </Button>
      </form>

      <p className="mt-5 text-center text-[13px] text-ink-3">
        {isRegister ? "Already have an account?" : "New to Clario?"}{" "}
        <button
          type="button"
          className="font-medium text-ink underline-offset-2 hover:underline"
          onClick={() => {
            setIsRegister((r) => !r)
            setError("")
          }}
        >
          {isRegister ? "Sign in" : "Create a workspace"}
        </button>
      </p>
    </div>
  )
}

export default function LoginPage() {
  const { resolved } = useTheme()
  return (
    <div className="app-ui grid min-h-[100dvh] lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]" data-theme={resolved}>
      <div className="flex flex-col px-6 py-6 sm:px-10">
        <Link href="/" className="inline-flex w-fit items-center gap-1.5 text-[13px] text-ink-3 hover:text-ink">
          <ArrowLeft className="h-3.5 w-3.5" /> Back to site
        </Link>
        <div className="flex flex-1 items-center justify-center py-10">
          <Suspense>
            <LoginForm />
          </Suspense>
        </div>
      </div>
      <div className={cn("hidden flex-col justify-center gap-8 border-l border-line bg-sunken px-14 lg:flex")}>
        <div className="max-w-[400px]">
          <p className="text-[15px] font-semibold tracking-[-0.01em]">The AI drafts. You decide.</p>
          <p className="mt-1.5 text-ink-3">
            Clario answers routine questions on its own and hands you the rest, with a reply already written and the customer&apos;s history beside it.
          </p>
        </div>
        <DraftPreview />
      </div>
    </div>
  )
}
