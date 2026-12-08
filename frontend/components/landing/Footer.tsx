import Link from "next/link"
import { Mark } from "@/components/app/ui"

const LINKS = [
  { label: "Product", href: "#product" },
  { label: "How it works", href: "#how-it-works" },
  { label: "Chat with us", href: "/chat" },
  { label: "Sign in", href: "/login" },
]

export default function Footer() {
  return (
    <footer className="border-t border-line">
      <div className="mx-auto flex max-w-[1120px] flex-wrap items-center gap-x-6 gap-y-3 px-6 py-8 text-[13px] max-sm:px-4">
        <span className="flex items-center gap-2 font-semibold">
          <Mark className="h-[18px] w-[18px]" /> Clario
        </span>
        <span className="text-ink-3">© {new Date().getFullYear()} Clario</span>
        <nav className="ml-auto flex flex-wrap gap-x-5 gap-y-2 max-sm:ml-0" aria-label="Footer">
          {LINKS.map((l) => (
            <Link key={l.label} href={l.href} className="text-ink-2 hover:text-ink">
              {l.label}
            </Link>
          ))}
        </nav>
      </div>
    </footer>
  )
}
