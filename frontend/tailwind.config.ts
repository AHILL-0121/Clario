import type { Config } from "tailwindcss"

const config: Config = {
  darkMode: ["class"],
  content: [
    "./pages/**/*.{ts,tsx}",
    "./components/**/*.{ts,tsx}",
    "./app/**/*.{ts,tsx}",
    "./src/**/*.{ts,tsx}",
  ],
  prefix: "",
  theme: {
    container: {
      center: true,
      padding: "2rem",
      screens: { "2xl": "1400px" },
    },
    extend: {
      colors: {
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        primary: {
          DEFAULT: "hsl(var(--primary))",
          foreground: "hsl(var(--primary-foreground))",
        },
        secondary: {
          DEFAULT: "hsl(var(--secondary))",
          foreground: "hsl(var(--secondary-foreground))",
        },
        destructive: {
          DEFAULT: "hsl(var(--destructive))",
          foreground: "hsl(var(--destructive-foreground))",
        },
        muted: {
          DEFAULT: "hsl(var(--muted))",
          foreground: "hsl(var(--muted-foreground))",
        },
        accent: {
          DEFAULT: "hsl(var(--accent))",
          foreground: "hsl(var(--accent-foreground))",
        },
        card: {
          DEFAULT: "hsl(var(--card))",
          foreground: "hsl(var(--card-foreground))",
        },
        // Workspace tokens (see globals.css). Semantic: `ai` = AI awaiting a human,
        // `crit` = upset customer / escalation. Everything else is ink on neutrals.
        canvas: "rgb(var(--c-canvas) / <alpha-value>)",
        panel: "rgb(var(--c-panel) / <alpha-value>)",
        sunken: "rgb(var(--c-sunken) / <alpha-value>)",
        hover: "rgb(var(--c-hover) / <alpha-value>)",
        line: {
          DEFAULT: "rgb(var(--c-line) / <alpha-value>)",
          strong: "rgb(var(--c-line-strong) / <alpha-value>)",
        },
        ink: {
          DEFAULT: "rgb(var(--c-ink) / <alpha-value>)",
          2: "rgb(var(--c-ink-2) / <alpha-value>)",
          3: "rgb(var(--c-ink-3) / <alpha-value>)",
        },
        ai: {
          DEFAULT: "rgb(var(--c-ai) / <alpha-value>)",
          ink: "rgb(var(--c-ai-ink) / <alpha-value>)",
          soft: "rgb(var(--c-ai-soft) / <alpha-value>)",
        },
        crit: {
          DEFAULT: "rgb(var(--c-crit) / <alpha-value>)",
          soft: "rgb(var(--c-crit-soft) / <alpha-value>)",
        },
        warn: {
          DEFAULT: "rgb(var(--c-warn) / <alpha-value>)",
          soft: "rgb(var(--c-warn-soft) / <alpha-value>)",
        },
        ok: {
          DEFAULT: "rgb(var(--c-ok) / <alpha-value>)",
          soft: "rgb(var(--c-ok-soft) / <alpha-value>)",
        },
        note: {
          DEFAULT: "rgb(var(--c-note) / <alpha-value>)",
          line: "rgb(var(--c-note-line) / <alpha-value>)",
        },
        // Clario Meridian Design System Palette
        meridian: {
          signal: "var(--signal)",           // #C8412D - Primary action, alerts
          "signal-light": "var(--signal-light)", // #FEF0EE - Signal backgrounds
          "signal-mid": "var(--signal-mid)",     // #E5705B - Signal hover
          forest: "var(--forest)",           // #1E6E4E - Success, completed
          "forest-light": "var(--forest-light)", // #E8F5EF - Success backgrounds
          sage: "var(--sage)",               // #5A876C - In progress, neutral
          "sage-light": "var(--sage-light)",     // #ECF2EE - Sage backgrounds
          ink: "var(--ink)",                 // #1C1815 - Primary text
          cream: "var(--cream)",             // #F4F0E8 - Surface warm
          surface: "var(--surface)",         // #FDFCF9 - Main background
          stone: "var(--stone)",             // #5A554F - Secondary text
          "stone-light": "var(--stone-light)",   // #9E9890 - Tertiary text
          border: "var(--border-meridian)",  // #E3DDD4 - Borders
        },
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
      },
      keyframes: {
        "accordion-down": {
          from: { height: "0" },
          to: { height: "var(--radix-accordion-content-height)" },
        },
        "accordion-up": {
          from: { height: "var(--radix-accordion-content-height)" },
          to: { height: "0" },
        },
        shimmer: {
          "0%": { backgroundPosition: "-200% 0" },
          "100%": { backgroundPosition: "200% 0" },
        },
      },
      animation: {
        "accordion-down": "accordion-down 0.2s ease-out",
        "accordion-up": "accordion-up 0.2s ease-out",
        shimmer: "shimmer 1.5s infinite linear",
      },
      backdropBlur: { xs: "2px" },
      boxShadow: { pop: "var(--shadow-pop)" },
      fontFamily: {
        mono: ["var(--font-mono)", "ui-monospace", "monospace"],
      },
    },
  },
  plugins: [require("tailwindcss-animate")],
}

export default config
