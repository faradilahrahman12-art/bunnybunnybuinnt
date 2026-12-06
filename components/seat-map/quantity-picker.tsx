'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { Armchair, ChevronDown } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

export const QUANTITY_OPTIONS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]

const GRID_OPTIONS = [1, 2, 3, 4, 5] as const
const LARGE_GROUP_START = 6
const LARGE_GROUP_OPTIONS = QUANTITY_OPTIONS.filter((option) => option >= LARGE_GROUP_START)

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
  const firstOptionRef = useRef<HTMLButtonElement>(null)
  const isLargeGroup = choice >= LARGE_GROUP_START

  useEffect(() => {
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    firstOptionRef.current?.focus()

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose?.()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [onClose])

  const optionClass = (selected: boolean) =>
    cn(
      'h-12 rounded-xl border bg-background text-base font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-primary',
      selected ? 'border-2 border-foreground' : 'border-border hover:border-foreground/50',
    )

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
        className="relative mx-auto flex w-full max-w-xl flex-col gap-5 rounded-t-3xl border-x border-t bg-card px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-6 text-card-foreground shadow-2xl animate-in slide-in-from-bottom duration-300"
      >
        <div className="flex flex-col items-center gap-2">
          <h2 id={titleId} className="text-center text-xl font-bold">
            How many tickets?
          </h2>
          <p className="flex items-center gap-1.5 text-sm text-muted-foreground" aria-live="polite">
            <span className="flex" aria-hidden="true">
              <Armchair className="size-4" />
              {choice > 1 && <Armchair className="-ml-1 size-4" />}
            </span>
            {choice === 1 ? '1 seat' : 'You\u2019ll be seated together'}
          </p>
        </div>

        <div role="radiogroup" aria-labelledby={titleId} className="grid grid-cols-3 gap-2">
          {GRID_OPTIONS.map((option, index) => (
            <button
              key={option}
              ref={index === 0 ? firstOptionRef : undefined}
              type="button"
              role="radio"
              aria-checked={choice === option}
              onClick={() => setChoice(option)}
              className={optionClass(choice === option)}
            >
              {option}
            </button>
          ))}
          <button
            type="button"
            role="radio"
            aria-checked={isLargeGroup}
            aria-label="6 or more"
            onClick={() => {
              if (!isLargeGroup) setChoice(LARGE_GROUP_START)
            }}
            className={optionClass(isLargeGroup)}
          >
            6+
          </button>
        </div>

        {isLargeGroup && (
          <div className="relative">
            <label htmlFor={`${titleId}-large`} className="sr-only">
              Exact number of tickets
            </label>
            <select
              id={`${titleId}-large`}
              value={choice}
              onChange={(event) => setChoice(Number(event.target.value))}
              className="h-12 w-full appearance-none rounded-xl border border-border bg-background text-center text-base font-medium outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              {LARGE_GROUP_OPTIONS.map((option) => (
                <option key={option} value={option}>
                  {option} tickets
                </option>
              ))}
            </select>
            <ChevronDown
              className="pointer-events-none absolute right-4 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
          </div>
        )}

        <Button className="h-12 w-full rounded-xl text-base font-semibold" onClick={() => onConfirm(choice)}>
          Continue
        </Button>
      </div>
    </div>
  )
}
