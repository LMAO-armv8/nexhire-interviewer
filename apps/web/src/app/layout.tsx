import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import { BRAND } from '@/lib/brand'
import './globals.css'

export const metadata: Metadata = { title: { default: BRAND, template: `%s | ${BRAND}` }, robots: { index: false } }

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="en"><body>{children}</body></html>
}
