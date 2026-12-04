'use client'

import { useState, type ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { ListingsSheet } from './listings-sheet'
import { QUANTITY_OPTIONS } from './quantity-picker'
import { formatMoney, type SortOrder } from './types'

const SORT_OPTIONS: { value: SortOrder; label: string }[] = [
  { value: 'price-asc', label: 'Lowest Price' },
  { value: 'price-desc', label: 'Highest Price' },
  { value: 'section', label: 'Section' },
]

export type PriceRange = [number, number]

type Props = {
  open: boolean
  onClose: () => void
  quantity: number
  onQuantityChange: (quantity: number) => void
  priceBounds: PriceRange
  priceRange: PriceRange
  onPriceRangeChange: (range: PriceRange) => void
  currency: string
  sort: SortOrder
  onSortChange: (sort: SortOrder) => void
  resultCount: number
}

export function FiltersSheet({
  open,
  onClose,
  quantity,
  onQuantityChange,
  priceBounds,
  priceRange,
  onPriceRangeChange,
  currency,
  sort,
  onSortChange,
  resultCount,
}: Props) {
  return (
    <ListingsSheet
      open={open}
      title="Filters"
      closeLabel="Close filters"
      onClose={onClose}
      footer={
        <Button className="h-12 w-full rounded-xl text-base font-semibold" onClick={onClose}>
          Show {resultCount} {resultCount === 1 ? 'listing' : 'listings'}
        </Button>
      }
    >
      <div className="flex flex-col px-1">
        <section className="flex flex-col gap-3 border-b pb-5">
          <label htmlFor="filters-quantity" className="text-sm font-bold">
            Number of tickets
          </label>
          <div className="relative">
            <select
              id="filters-quantity"
              value={quantity}
              onChange={(event) => onQuantityChange(Number(event.target.value))}
              className="h-12 w-full appearance-none rounded-xl border bg-muted/40 px-4 text-sm outline-none focus-visible:border-primary"
            >
              {QUANTITY_OPTIONS.map((option) => (
                <option key={option} value={option}>
                  {option} {option === 1 ? 'ticket' : 'tickets'}
                </option>
              ))}
            </select>
            <ChevronDown
              className="pointer-events-none absolute right-4 top-1/2 size-4 -translate-y-1/2"
              aria-hidden="true"
            />
          </div>
        </section>

        <Collapsible title="Price per ticket">
          <PriceSlider bounds={priceBounds} value={priceRange} onChange={onPriceRangeChange} currency={currency} />
        </Collapsible>

        <Collapsible title="Sort by">
          <div role="radiogroup" aria-label="Sort by" className="flex flex-col gap-3">
            {SORT_OPTIONS.map((option) => {
              const active = sort === option.value
              return (
                <button
                  key={option.value}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => onSortChange(option.value)}
                  className="flex items-center gap-3 text-left text-sm"
                >
                  <span
                    className={cn(
                      'grid size-5 place-items-center rounded-full border-2',
                      active ? 'border-primary' : 'border-muted-foreground/40',
                    )}
                    aria-hidden="true"
                  >
                    {active && <span className="size-2.5 rounded-full bg-primary" />}
                  </span>
                  {option.label}
                </button>
              )
            })}
          </div>
        </Collapsible>
      </div>
    </ListingsSheet>
  )
}

function Collapsible({ title, children }: { title: string; children: ReactNode }) {
  const [open, setOpen] = useState(true)
  return (
    <section className="flex flex-col border-b py-5 last:border-b-0">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="flex items-center justify-between text-sm font-bold"
      >
        {title}
        <ChevronDown className={cn('size-5 transition-transform', open && 'rotate-180')} aria-hidden="true" />
      </button>
      {open && <div className="pt-4">{children}</div>}
    </section>
  )
}

const THUMB =
  'pointer-events-none absolute inset-x-0 top-1/2 h-0 w-full -translate-y-1/2 appearance-none bg-transparent [&::-webkit-slider-thumb]:pointer-events-auto [&::-webkit-slider-thumb]:size-6 [&::-webkit-slider-thumb]:cursor-pointer [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-4 [&::-webkit-slider-thumb]:border-card [&::-webkit-slider-thumb]:bg-primary [&::-webkit-slider-thumb]:shadow [&::-moz-range-thumb]:pointer-events-auto [&::-moz-range-thumb]:size-5 [&::-moz-range-thumb]:cursor-pointer [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-4 [&::-moz-range-thumb]:border-card [&::-moz-range-thumb]:bg-primary'

function PriceSlider({
  bounds,
  value,
  onChange,
  currency,
}: {
  bounds: PriceRange
  value: PriceRange
  onChange: (range: PriceRange) => void
  currency: string
}) {
  const [min, max] = bounds
  const span = Math.max(max - min, 1)
  const left = ((value[0] - min) / span) * 100
  const right = ((value[1] - min) / span) * 100
  const step = Math.max(Math.round(span / 100), 1)

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2">
        <span className="rounded-md bg-foreground px-2 py-1 text-xs font-semibold text-background">
          {formatMoney(value[0], currency)}
        </span>
        <span className="rounded-md bg-foreground px-2 py-1 text-xs font-semibold text-background">
          {formatMoney(value[1], currency)}
          {value[1] >= max ? '+' : ''}
        </span>
      </div>
      <div className="relative h-6">
        <div className="absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 rounded-full bg-muted" />
        <div
          className="absolute top-1/2 h-1 -translate-y-1/2 rounded-full bg-primary"
          style={{ left: `${left}%`, right: `${100 - right}%` }}
        />
        <input
          type="range"
          aria-label="Minimum price"
          min={min}
          max={max}
          step={step}
          value={value[0]}
          onChange={(event) => onChange([Math.min(Number(event.target.value), value[1]), value[1]])}
          className={THUMB}
        />
        <input
          type="range"
          aria-label="Maximum price"
          min={min}
          max={max}
          step={step}
          value={value[1]}
          onChange={(event) => onChange([value[0], Math.max(Number(event.target.value), value[0])])}
          className={THUMB}
        />
      </div>
    </div>
  )
}
