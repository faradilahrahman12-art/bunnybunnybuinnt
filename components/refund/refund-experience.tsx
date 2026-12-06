'use client'

import { useState } from 'react'
import Image from 'next/image'
import { RefundForm } from '@/components/refund/refund-form'
import { RefundSuccess } from '@/components/refund/refund-success'
import type { SubmittedRefund } from '@/lib/refunds/types'

export function RefundExperience() {
  const [submitted, setSubmitted] = useState<SubmittedRefund | null>(null)

  if (submitted) return <RefundSuccess refund={submitted} />

  return (
    <div className="flex w-full max-w-lg flex-col items-center gap-6">
      <header className="flex flex-col items-center gap-3 text-center">
        <Image
          src="/bunny-logo.jpg"
          alt="BunnyTicket"
          width={72}
          height={72}
          priority
          className="size-18 rounded-full border-4 border-card object-cover shadow-lg shadow-primary/20"
        />
        <div className="flex flex-col gap-1">
          <h1 className="text-balance text-2xl font-extrabold tracking-tight text-foreground sm:text-3xl">
            Request a Refund
          </h1>
          <p className="text-pretty text-sm leading-relaxed text-muted-foreground">
            Verify your order, tell us where to send the money, and attach your proof of payment.
          </p>
        </div>
      </header>

      <RefundForm onSubmitted={setSubmitted} />

      <p className="text-center text-xs leading-relaxed text-muted-foreground">
        Your bank details and files are encrypted in transit and only visible to the BunnyTicket team.
      </p>
    </div>
  )
}
