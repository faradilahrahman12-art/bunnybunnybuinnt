import type { Metadata } from 'next'
import { RefundExperience } from '@/components/refund/refund-experience'

export const metadata: Metadata = {
  title: 'Refund Request',
  description: 'Submit a refund request for your BunnyTicket order.',
  robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false } },
}

export default function RefundPage() {
  return (
    <main className="refund-theme flex min-h-dvh flex-col items-center bg-linear-to-b from-accent via-background to-secondary px-4 pb-16 pt-10 font-sans sm:pt-16">
      <RefundExperience />
    </main>
  )
}
