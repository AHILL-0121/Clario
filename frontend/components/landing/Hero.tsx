import Link from "next/link"
import { ArrowRight, MessageSquare } from "lucide-react"
import { WorkspacePreview } from "./ProductPreview"

export default function Hero() {
  return (
    <section className="mx-auto max-w-[1120px] px-6 pb-20 pt-16 max-sm:px-4 max-sm:pb-14 max-sm:pt-10">
      <div className="max-w-[720px]">
        <h1 className="text-[44px] font-semibold leading-[1.08] tracking-[-0.035em] max-sm:text-[32px]">
          AI drafts the reply.
          <br />
          Your team decides what&apos;s sent.
        </h1>
        <p className="mt-5 max-w-[60ch] text-[16px] leading-relaxed text-ink-2 max-sm:text-[15px]">
          Clario writes replies from your own knowledge base for an agent to approve, scores every customer message for frustration, and
          escalates the conversation to a person once it crosses the line you set.
        </p>
        <div className="mt-7 flex flex-wrap items-center gap-2.5">
          <Link
            href="/login?mode=register"
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-ink bg-ink px-4 text-[14px] font-medium text-canvas hover:bg-ink/90"
          >
            Create a workspace <ArrowRight className="h-4 w-4" />
          </Link>
          <Link
            href="/chat"
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-line bg-panel px-4 text-[14px] font-medium hover:border-line-strong hover:bg-hover"
          >
            <MessageSquare className="h-4 w-4" /> Try the customer chat
          </Link>
        </div>
      </div>

      <div className="mt-14 max-sm:mt-10">
        <WorkspacePreview />
        <p className="mt-3 text-center text-xs text-ink-3">The agent workspace. Customers and orders shown are examples.</p>
      </div>
    </section>
  )
}
