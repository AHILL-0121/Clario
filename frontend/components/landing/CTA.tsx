import Link from "next/link"
import { ArrowRight } from "lucide-react"

export default function CTA() {
  return (
    <section className="border-t border-line">
      <div className="mx-auto flex max-w-[1120px] flex-wrap items-center justify-between gap-6 px-6 py-16 max-sm:px-4 max-sm:py-12">
        <div>
          <h2 className="text-[26px] font-semibold tracking-[-0.025em]">Try it on your own questions</h2>
          <p className="mt-1.5 text-ink-2">Create a workspace, add a few articles, and send it the questions your customers ask.</p>
        </div>
        <Link
          href="/login?mode=register"
          className="inline-flex h-10 items-center gap-2 rounded-lg border border-ink bg-ink px-4 text-[14px] font-medium text-canvas hover:bg-ink/90"
        >
          Create a workspace <ArrowRight className="h-4 w-4" />
        </Link>
      </div>
    </section>
  )
}
