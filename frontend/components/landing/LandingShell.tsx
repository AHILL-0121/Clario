"use client"
import { useTheme } from "@/lib/theme"

/** Puts the marketing site on the workspace tokens, fonts and light/dark theme. */
export default function LandingShell({ children }: { children: React.ReactNode }) {
  const { resolved } = useTheme()
  return (
    <div className="app-ui min-h-screen" data-theme={resolved}>
      {children}
    </div>
  )
}
