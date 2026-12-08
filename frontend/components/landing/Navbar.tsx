"use client"
import { useEffect, useState } from "react"
import Link from "next/link"
import { Menu, MessageSquare, Moon, Sun, X } from "lucide-react"
import { useAuthStore } from "@/lib/store"
import { useTheme } from "@/lib/theme"
import { cn } from "@/lib/utils"
import { Mark } from "@/components/app/ui"

const NAV_LINKS = [
  { label: "Product", href: "#product" },
  { label: "How it works", href: "#how-it-works" },
]

const primary = "inline-flex h-[32px] items-center gap-1.5 rounded-lg border border-ink bg-ink px-3.5 text-[13px] font-medium text-canvas hover:bg-ink/90"

export default function Navbar() {
  const [scrolled, setScrolled] = useState(false)
  const [open, setOpen] = useState(false)
  const token = useAuthStore((s) => s.token)
  const { resolved, toggle } = useTheme()

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8)
    onScroll()
    window.addEventListener("scroll", onScroll, { passive: true })
    return () => window.removeEventListener("scroll", onScroll)
  }, [])

  return (
    <header className={cn("sticky top-0 z-50 border-b transition-colors", scrolled || open ? "border-line bg-canvas/90 backdrop-blur" : "border-transparent")}>
      <div className="mx-auto flex h-14 max-w-[1120px] items-center gap-6 px-6 max-sm:px-4">
        <Link href="/" className="flex items-center gap-2 font-semibold tracking-[-0.01em]">
          <Mark className="h-[22px] w-[22px]" /> Clario
        </Link>

        <nav className="flex items-center gap-1 max-md:hidden" aria-label="Sections">
          {NAV_LINKS.map((l) => (
            <a key={l.href} href={l.href} className="rounded-lg px-3 py-1.5 text-ink-2 hover:bg-hover hover:text-ink">
              {l.label}
            </a>
          ))}
        </nav>

        <div className="ml-auto flex items-center gap-1.5">
          <button
            onClick={toggle}
            aria-label="Toggle theme"
            className="grid h-[32px] w-[32px] place-items-center rounded-lg text-ink-2 hover:bg-hover hover:text-ink"
          >
            {resolved === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
          <Link href="/chat" className="inline-flex h-[32px] items-center gap-1.5 rounded-lg px-3 text-[13px] text-ink-2 hover:bg-hover hover:text-ink max-md:hidden">
            <MessageSquare className="h-3.5 w-3.5" /> Chat with us
          </Link>
          {token ? (
            <Link href="/dashboard" className={cn(primary, "max-md:hidden")}>
              Open workspace
            </Link>
          ) : (
            <>
              <Link href="/login" className="inline-flex h-[32px] items-center rounded-lg px-3 text-[13px] text-ink-2 hover:bg-hover hover:text-ink max-md:hidden">
                Sign in
              </Link>
              <Link href="/login?mode=register" className={cn(primary, "max-md:hidden")}>
                Create a workspace
              </Link>
            </>
          )}
          <button
            onClick={() => setOpen((o) => !o)}
            aria-label="Menu"
            aria-expanded={open}
            className="hidden h-[32px] w-[32px] place-items-center rounded-lg text-ink-2 hover:bg-hover max-md:grid"
          >
            {open ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {open && (
        <div className="space-y-1 border-t border-line px-4 pb-4 pt-2 md:hidden">
          {NAV_LINKS.map((l) => (
            <a key={l.href} href={l.href} onClick={() => setOpen(false)} className="block rounded-lg px-3 py-2 text-ink-2 hover:bg-hover">
              {l.label}
            </a>
          ))}
          <Link href="/chat" className="block rounded-lg px-3 py-2 text-ink-2 hover:bg-hover">
            Chat with us
          </Link>
          {token ? (
            <Link href="/dashboard" className={cn(primary, "mt-2 w-full justify-center")}>
              Open workspace
            </Link>
          ) : (
            <>
              <Link href="/login" className="block rounded-lg px-3 py-2 text-ink-2 hover:bg-hover">
                Sign in
              </Link>
              <Link href="/login?mode=register" className={cn(primary, "mt-2 w-full justify-center")}>
                Create a workspace
              </Link>
            </>
          )}
        </div>
      )}
    </header>
  )
}
