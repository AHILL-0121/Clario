"use client"
import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import useSWR from "swr"
import { Search } from "lucide-react"
import { customersApi, ticketsApi, type Customer } from "@/lib/api"
import { errorMessage, toast } from "@/hooks/useToast"
import { formatDate, timeAgo } from "@/lib/utils"
import { Avatar, Card, Chip, EmptyState, ErrorBanner, PageHeader } from "@/components/app/ui"

export default function CustomersPage() {
  const [search, setSearch] = useState("")
  const [query, setQuery] = useState("")

  useEffect(() => {
    const id = window.setTimeout(() => setQuery(search.trim()), 250)
    return () => window.clearTimeout(id)
  }, [search])

  const { data: customers, isLoading, error, mutate } = useSWR(
    ["customers", query],
    () => customersApi.list({ search: query || undefined, limit: 50 }).then((r) => r.data),
    { refreshInterval: 30_000, keepPreviousData: true }
  )

  const router = useRouter()

  async function openLatestTicket(c: Customer) {
    try {
      const { data } = await ticketsApi.list({ customer_id: c.id, limit: 100 })
      const latest = [...data].sort((a, b) => b.created_at.localeCompare(a.created_at))[0]
      if (latest) router.push(`/dashboard/tickets/${latest.id}`)
      else toast({ title: `${c.full_name} has no tickets yet` })
    } catch (err) {
      toast({ title: "Couldn't open their ticket", description: errorMessage(err), variant: "destructive" })
    }
  }

  return (
    <div>
      <PageHeader
        title="Customers"
        description="Everyone who has contacted you, synced from your CRM and support channels."
        actions={
          <label className="flex h-[30px] w-[280px] items-center gap-2 rounded-lg border border-line bg-panel px-2.5 text-ink-3 focus-within:border-ink-3 max-sm:w-full">
            <Search className="h-3.5 w-3.5 flex-none" />
            <span className="sr-only">Search customers</span>
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, email, phone"
              className="w-full bg-transparent text-[13px] text-ink outline-none placeholder:text-ink-3"
            />
          </label>
        }
      />

      {error && (
        <div className="mb-4">
          <ErrorBanner onRetry={() => mutate()}>Couldn&apos;t load customers.</ErrorBanner>
        </div>
      )}

      <Card className="overflow-hidden">
        <div className="grid grid-cols-[minmax(0,1.4fr)_minmax(0,1.4fr)_minmax(0,1fr)_110px_110px] gap-4 border-b border-line px-4 py-2.5 text-[11.5px] font-medium uppercase tracking-[0.06em] text-ink-3 max-md:hidden">
          <span>Name</span>
          <span>Email</span>
          <span>Phone</span>
          <span>Source</span>
          <span className="text-right">Added</span>
        </div>

        {isLoading &&
          Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="flex items-center gap-3 border-b border-line px-4 py-3 last:border-0">
              <div className="skeleton h-7 w-7 rounded-full" />
              <div className="skeleton h-3 w-1/4" />
              <div className="skeleton ml-auto h-3 w-1/5" />
            </div>
          ))}

        {!isLoading && customers?.length === 0 && (
          <EmptyState title={query ? "No matches" : "No customers yet"}>
            {query ? "Try a different name, email or phone number." : "Customers appear here when they start a conversation or sync from your CRM."}
          </EmptyState>
        )}

        {(customers ?? []).map((c: Customer) => (
          <button
            type="button"
            key={c.id}
            onClick={() => openLatestTicket(c)}
            title="Open their latest ticket"
            className="w-full text-left grid grid-cols-[minmax(0,1.4fr)_minmax(0,1.4fr)_minmax(0,1fr)_110px_110px] items-center gap-4 border-b border-line px-4 py-2.5 last:border-0 hover:bg-hover max-md:grid-cols-[minmax(0,1fr)_auto] max-md:gap-x-3 max-md:gap-y-0.5"
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <Avatar name={c.full_name} />
              <span className="truncate font-medium">{c.full_name}</span>
              {c.is_vip && (
                <span className="flex-none rounded bg-ai-soft px-1.5 py-px font-mono text-[10.5px] font-medium tracking-[0.04em] text-ai-ink">VIP</span>
              )}
            </div>
            <span className="truncate font-mono text-xs text-ink-2 max-md:order-3 max-md:col-span-2 max-md:pl-[38px]">
              {c.email ?? <span className={c.phone ? "text-ink-3 max-md:hidden" : "text-ink-3"}>–</span>}
              {!c.email && c.phone && <span className="md:hidden">{c.phone}</span>}
            </span>
            <span className="truncate font-mono text-xs text-ink-2 max-md:hidden">{c.phone ?? <span className="text-ink-3">–</span>}</span>
            <span className="max-md:hidden">
              <Chip className="capitalize">{c.crm_source ?? "Direct"}</Chip>
            </span>
            <span className="text-right text-xs text-ink-3 max-md:order-2" title={formatDate(c.created_at)}>
              {timeAgo(c.created_at)}
            </span>
          </button>
        ))}
      </Card>
      {customers && customers.length === 50 && (
        <p className="mt-3 text-center text-xs text-ink-3">Showing the first 50. Search to narrow down.</p>
      )}
    </div>
  )
}
