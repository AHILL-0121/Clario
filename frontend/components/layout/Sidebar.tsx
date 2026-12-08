"use client"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import { LogOut } from "lucide-react"
import { cn } from "@/lib/utils"
import { useAuthStore } from "@/lib/store"
import { routeFor, type NavItem } from "@/lib/roles"
import { Avatar, Mark } from "@/components/app/ui"

/** 56px icon rail with hover labels (sampleUI.html); a bottom tab bar below 960px. */
export default function Sidebar({ nav, badgeHref }: { nav: NavItem[]; badgeHref?: string }) {
  const pathname = usePathname()
  const router = useRouter()
  const { user, logout } = useAuthStore()
  const active = routeFor(pathname)?.href ?? (nav.find((n) => pathname === n.href)?.href)
  const settings = nav.find((n) => n.href.endsWith("/settings"))
  const main = nav.filter((n) => n !== settings)

  const item = ({ href, label, icon: Icon }: NavItem) => (
    <Link
      key={href}
      href={href}
      aria-label={label}
      aria-current={active === href ? "page" : undefined}
      className={cn(
        "group relative grid h-9 w-9 place-items-center rounded-lg text-ink-3 transition-colors hover:bg-hover hover:text-ink",
        active === href && "bg-panel text-ink shadow-[inset_0_0_0_1px_rgb(var(--c-line))]"
      )}
    >
      <Icon className="h-4 w-4" strokeWidth={1.7} />
      {badgeHref === href && (
        <span className="absolute right-[5px] top-[5px] h-[7px] w-[7px] rounded-full bg-crit shadow-[0_0_0_2px_rgb(var(--c-canvas))]" />
      )}
      <span className="pointer-events-none absolute left-[calc(100%+10px)] top-1/2 z-30 -translate-x-1 -translate-y-1/2 whitespace-nowrap rounded-md bg-ink px-2 py-1 text-xs font-medium text-canvas opacity-0 transition group-hover:translate-x-0 group-hover:opacity-100 group-focus-visible:translate-x-0 group-focus-visible:opacity-100 max-[959px]:hidden">
        {label}
      </span>
    </Link>
  )

  return (
    <nav
      aria-label="Primary"
      className="row-span-2 flex flex-col items-center gap-0.5 border-r border-line bg-canvas py-2.5 max-[959px]:row-span-1 max-[959px]:row-start-3 max-[959px]:flex-row max-[959px]:justify-around max-[959px]:border-r-0 max-[959px]:border-t max-[959px]:px-1 max-[959px]:py-0"
    >
      <div className="mb-3.5 grid h-8 w-8 place-items-center text-ink max-[959px]:hidden" title="Clario">
        <Mark className="h-[22px] w-[22px]" />
      </div>
      {main.map(item)}
      <div className="flex-1 max-[959px]:hidden" />
      {settings && item(settings)}
      <button
        onClick={() => {
          logout()
          router.push("/login")
        }}
        className="group relative mt-1.5 grid h-9 w-9 place-items-center rounded-lg hover:bg-hover max-[959px]:hidden"
        aria-label={`Sign out ${user?.full_name ?? ""}`}
      >
        <Avatar name={user?.full_name ?? "?"} className="group-hover:hidden" />
        <LogOut className="hidden h-4 w-4 text-ink-2 group-hover:block" strokeWidth={1.7} />
        <span className="pointer-events-none absolute left-[calc(100%+10px)] top-1/2 z-30 -translate-y-1/2 whitespace-nowrap rounded-md bg-ink px-2 py-1 text-xs font-medium text-canvas opacity-0 transition group-hover:opacity-100">
          Sign out · {user?.email}
        </span>
      </button>
    </nav>
  )
}
