import './globals.css'
import type { ReactNode } from 'react'

export const metadata = {
  title: 'TobeTech Vending Dashboard',
  description: 'Realtime vending machine dashboard',
}

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="th">
      <body>{children}</body>
    </html>
  )
}
