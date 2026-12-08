import { Suspense } from "react"
import TicketWorkspace from "@/components/app/tickets/TicketWorkspace"

// The workspace owns all panes; the page segments below only drive the URL.
export default function TicketsLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      {/* useSearchParams (?view=) needs a Suspense boundary for the static build */}
      <Suspense>
        <TicketWorkspace />
      </Suspense>
      {children}
    </>
  )
}
