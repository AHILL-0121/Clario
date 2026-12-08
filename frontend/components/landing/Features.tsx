import { BarChart3, Gauge, Link2, ShieldCheck } from "lucide-react"
import { cn } from "@/lib/utils"
import { DraftPreview, EscalationPreview, QueuePreview } from "./ProductPreview"

const SHOWCASE = [
  {
    eyebrow: "The queue",
    title: "Sorted by who needs a person",
    body: "Escalated conversations sit at the top, most frustrated first. Below them are drafts waiting for review, then new tickets. Every row shows the customer's latest frustration score, so you can see a conversation going wrong before it's escalated.",
    visual: <QueuePreview className="rounded-xl border border-line bg-canvas" />,
  },
  {
    eyebrow: "AI drafts",
    title: "A suggested reply, never a surprise",
    body: "When a customer writes in, Clario looks up the matching articles in your knowledge base and drafts a reply. An agent sends it, edits it or throws it away. Drafts are marked as unsent until someone acts on them.",
    visual: <DraftPreview />,
  },
  {
    eyebrow: "Escalation",
    title: "Handed over before they give up",
    body: "Each customer message gets a frustration score from 0 to 1. When a conversation crosses your threshold, the ticket moves to Escalated and your team gets a live alert. The customer is told a person is taking over: in the chat if they're still there, or by email with a link if not.",
    visual: <EscalationPreview className="rounded-xl border border-line bg-panel p-4" />,
  },
]

const EXTRAS = [
  { icon: Gauge, title: "Your rules", body: "Set the frustration threshold, turn drafting or auto-escalation off, and pick a response-time target. Overdue tickets are flagged." },
  { icon: BarChart3, title: "Weekly report", body: "Tickets, resolutions, escalations and automation rate per week, with a short written summary of what changed." },
  { icon: ShieldCheck, title: "Roles", body: "Owners, admins, managers and agents each see and do only what their role allows." },
  { icon: Link2, title: "Share links", body: "Send a customer a private link to follow their ticket and reply without signing in." },
]

export default function Features() {
  return (
    <section id="product" className="scroll-mt-16 border-t border-line">
      <div className="mx-auto max-w-[1120px] px-6 py-20 max-sm:px-4 max-sm:py-14">
        <div className="space-y-20 max-sm:space-y-14">
          {SHOWCASE.map((s, i) => (
            <div key={s.title} className="grid items-center gap-12 md:grid-cols-2 max-md:gap-6">
              <div className={cn(i % 2 === 1 && "md:order-2")}>
                <p className="text-[12.5px] font-medium text-ink-3">{s.eyebrow}</p>
                <h2 className="mt-1.5 text-[26px] font-semibold leading-tight tracking-[-0.025em]">{s.title}</h2>
                <p className="mt-3 max-w-[52ch] leading-relaxed text-ink-2">{s.body}</p>
              </div>
              <div className="min-w-0">{s.visual}</div>
            </div>
          ))}
        </div>

        <div className="mt-24 grid grid-cols-4 gap-px overflow-hidden rounded-xl border border-line bg-line max-lg:grid-cols-2 max-sm:mt-16 max-sm:grid-cols-1">
          {EXTRAS.map(({ icon: Icon, title, body }) => (
            <div key={title} className="bg-panel p-5">
              <Icon className="h-4 w-4 text-ink-2" strokeWidth={1.7} />
              <h3 className="mt-3 font-semibold">{title}</h3>
              <p className="mt-1 text-[13px] leading-relaxed text-ink-2">{body}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}
