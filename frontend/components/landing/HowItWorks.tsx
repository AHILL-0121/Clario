const STEPS = [
  {
    title: "Write down what your team knows",
    body: "Add knowledge base articles: refund rules, delivery times, the exceptions. Drafts are grounded in what's written there, so keep it current.",
  },
  {
    title: "Let customers reach you",
    body: "Customers start a conversation from the chat on your site, and each one becomes a ticket. Agents can open a ticket for a customer too, and customer records sync from Zoho, HubSpot or Shopify.",
  },
  {
    title: "Review, send, step in",
    body: "Agents work one queue: approve or edit drafts, pick up escalations, and move each ticket along until it's resolved.",
  },
]

export default function HowItWorks() {
  return (
    <section id="how-it-works" className="scroll-mt-16 border-t border-line bg-panel">
      <div className="mx-auto max-w-[1120px] px-6 py-20 max-sm:px-4 max-sm:py-14">
        <h2 className="text-[26px] font-semibold tracking-[-0.025em]">How it works</h2>
        <ol className="mt-8 grid gap-8 md:grid-cols-3">
          {STEPS.map((s, i) => (
            <li key={s.title} className="border-t border-line pt-5">
              <span className="font-mono text-xs text-ink-3">0{i + 1}</span>
              <h3 className="mt-2 text-[15px] font-semibold">{s.title}</h3>
              <p className="mt-1.5 leading-relaxed text-ink-2">{s.body}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}
