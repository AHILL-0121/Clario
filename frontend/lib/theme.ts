"use client"
import { useCallback, useEffect, useState } from "react"

export type ThemePref = "light" | "dark" | "system"
type Resolved = "light" | "dark"

const KEY = "clario-theme"
const listeners = new Set<(p: ThemePref) => void>()

function readPref(): ThemePref {
  try {
    const v = localStorage.getItem(KEY)
    if (v === "light" || v === "dark") return v
  } catch {
    // storage blocked — fall back to system
  }
  return "system"
}

function systemDark() {
  return typeof window !== "undefined" && window.matchMedia("(prefers-color-scheme: dark)").matches
}

/** Theme for `.app-ui` roots. Follows the OS until the user picks one; shared across all mounted roots. */
export function useTheme() {
  const [pref, setPref] = useState<ThemePref>("system")
  const [sysDark, setSysDark] = useState(false)

  useEffect(() => {
    setPref(readPref())
    setSysDark(systemDark())
    const mq = window.matchMedia("(prefers-color-scheme: dark)")
    const onMq = (e: MediaQueryListEvent) => setSysDark(e.matches)
    mq.addEventListener("change", onMq)
    listeners.add(setPref)
    return () => {
      mq.removeEventListener("change", onMq)
      listeners.delete(setPref)
    }
  }, [])

  const resolved: Resolved = pref === "system" ? (sysDark ? "dark" : "light") : pref

  const toggle = useCallback(() => {
    const next: ThemePref = resolved === "dark" ? "light" : "dark"
    try {
      localStorage.setItem(KEY, next)
    } catch {
      // non-persistent is fine
    }
    listeners.forEach((l) => l(next))
  }, [resolved])

  return { resolved, toggle }
}
