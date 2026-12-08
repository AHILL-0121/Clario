"use client"
import { useEffect, useMemo, useState } from "react"
import { usePathname, useRouter } from "next/navigation"
import { Moon, Search, Sun } from "lucide-react"
import Sidebar from "@/components/layout/Sidebar"
import CommandPalette from "@/components/app/CommandPalette"
import Toaster from "@/components/app/Toaster"
import { Mark } from "@/components/app/ui"
import { useTheme } from "@/lib/theme"
import { useAuthStore } from "@/lib/store"
import { routeFor, type NavItem } from "@/lib/roles"
import { cn } from "@/lib/utils"

/**
 * Workspace chrome from plan/sampleUI.html: icon rail + 48px top bar + content.
 * `fullBleed` routes (the ticket workspace) manage their own panes and scrolling.
 */
export default function AppShell({
  nav,
  section,
  pulse,
  badgeHref,
  fullBleed,
  children,
}: {
  nav: NavItem[]
  section: string
  pulse?: React.ReactNode
  badgeHref?: string
  fullBleed?: boolean
  children: React.ReactNode
}) {
  const { resolved, toggle } = useTheme()
  const [paletteOpen, setPaletteOpen] = useState(false)
  const pathname = usePathname()
  const router = useRouter()
  const logout = useAuthStore((s) => s.logout)
  const current = routeFor(pathname)?.label ?? nav.find((n) => n.href === pathname)?.label

  useEffect(() => {
    document.title = current ? `${current} · Clario` : "Clario"
  }, [current, pathname])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault()
        setPaletteOpen((o) => !o)
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [])

  const extra = useMemo(
    () => [
      { group: "Actions", label: resolved === "dark" ? "Switch to light theme" : "Switch to dark theme", run: toggle },
      {
        group: "Actions",
        label: "Sign out",
        run: () => {
          logout()
          router.push("/login")
        },
      },
    ],
    [resolved, toggle, logout, router]
  )

  return (
    <div
      className="app-ui grid h-[100dvh] grid-cols-[56px_minmax(0,1fr)] grid-rows-[48px_minmax(0,1fr)] max-[959px]:grid-cols-[minmax(0,1fr)] max-[959px]:grid-rows-[48px_minmax(0,1fr)_54px]"
      data-theme={resolved}
    >
      <Sidebar nav={nav} badgeHref={badgeHref} />

      <header className="flex min-w-0 items-center gap-4 border-b border-line px-4 max-[959px]:gap-2.5">
        <div className="flex items-center gap-2 whitespace-nowrap font-semibold">
          <Mark className="hidden h-[18px] w-[18px] max-[959px]:block" />
          {current ?? "Clario"} <span className="font-normal text-ink-3 max-[959px]:hidden">/ {section}</span>
        </div>
        <button
          onClick={() => setPaletteOpen(true)}
          className="flex h-[30px] w-[min(360px,36%)] items-center gap-2 rounded-lg border border-line bg-panel pl-2.5 pr-1.5 text-left text-ink-3 hover:border-line-strong max-[959px]:ml-auto max-[959px]:w-auto"
        >
          <Search className="h-3.5 w-3.5" />
          <span className="flex-1 max-[959px]:hidden">Search or jump to…</span>
          <kbd className="max-[959px]:hidden">Ctrl K</kbd>
        </button>
        <div className="ml-auto flex items-center gap-[18px] whitespace-nowrap text-[12.5px] text-ink-3 max-[959px]:hidden">{pulse}</div>
        <button className="grid h-[30px] w-[30px] place-items-center rounded-lg text-ink-2 hover:bg-hover hover:text-ink" aria-label="Toggle theme" onClick={toggle}>
          {resolved === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </button>
      </header>

      <main className={cn("min-h-0 min-w-0 max-[959px]:row-start-2", fullBleed ? "overflow-hidden" : "overflow-y-auto")}>
        {fullBleed ? children : <div className="mx-auto max-w-[1120px] px-8 py-7 max-[959px]:px-4 max-[959px]:py-5">{children}</div>}
      </main>

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} nav={nav} extra={extra} />
      <Toaster />
    </div>
  )
}
