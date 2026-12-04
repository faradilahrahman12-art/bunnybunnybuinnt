'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { Button } from '@/components/ui/button'

export const QUANTITY_OPTIONS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]

export function QuantityPicker({
  initial,
  onConfirm,
  onClose,
}: {
  initial: number
  onConfirm: (quantity: number) => void
  /** Omit on first open so the buyer must choose a quantity before seeing prices. */
  onClose?: () => void
}) {
  const [choice, setChoice] = useState(initial)
  const titleId = useId()
  const selectRef = useRef<HTMLSelectElement>(null)

  useEffect(() => {
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    selectRef.current?.focus()

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose?.()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [onClose])

  return (
    <div className="fixed inset-0 z-50 flex flex-col justify-end">
      <button
        type="button"
        aria-label="Close"
        tabIndex={-1}
        onClick={() => onClose?.()}
        className="absolute inset-0 cursor-default bg-background/60 animate-in fade-in-0"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative mx-auto flex w-full max-w-xl flex-col gap-4 rounded-t-3xl border-x border-t bg-card px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-6 text-card-foreground shadow-2xl animate-in slide-in-from-bottom duration-300"
      >
        <h2 id={titleId} className="text-center text-xl font-bold">
          How many tickets?
        </h2>

        <div className="relative">
          <label htmlFor={`${titleId}-qty`} className="sr-only">
            Number of tickets
          </label>
          <select
            ref={selectRef}
            id={`${titleId}-qty`}
            value={choice}
            onChange={(event) => setChoice(Number(event.target.value))}
            className="h-12 w-full appearance-none rounded-xl border-2 border-foreground/80 bg-background text-center text-base font-medium outline-none focus-visible:border-primary"
          >
            {QUANTITY_OPTIONS.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
          <ChevronDown
            className="pointer-events-none absolute right-4 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
        </div>

        <Button className="h-12 w-full rounded-xl text-base font-semibold" onClick={() => onConfirm(choice)}>
          Continue
        </Button>
      </div>
    </div>
  )
}
