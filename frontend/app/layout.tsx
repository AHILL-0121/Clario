import type { Metadata } from "next"
import { Cormorant_Garamond, DM_Sans, Instrument_Sans, JetBrains_Mono } from "next/font/google"
import "./globals.css"

// DM Sans + Cormorant stay for the marketing site; the app shell uses Instrument Sans.
const dmSans = DM_Sans({ subsets: ["latin"], variable: "--font-marketing" })
const instrument = Instrument_Sans({ subsets: ["latin"], variable: "--font-ui" })
const cormorant = Cormorant_Garamond({ subsets: ["latin"], weight: ["400", "500", "600", "700"], variable: "--font-display" })
const jetBrainsMono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-mono" })

export const metadata: Metadata = {
  title: "Clario: AI-drafted replies, human-approved support",
  description: "Clario drafts replies from your knowledge base for your team to approve, scores customer frustration, and escalates to a person before a customer gives up.",
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className={`${dmSans.variable} ${instrument.variable} ${cormorant.variable} ${jetBrainsMono.variable} min-h-screen bg-background text-foreground antialiased`}>
        {children}
      </body>
    </html>
  )
}
