'use client'

import { useMemo, useState } from 'react'
import { ArrowLeft, MapPin } from 'lucide-react'
import { cn } from '@/lib/utils'
import { countryFlag } from '@/lib/countries'
import type { EventWithSchedule } from '@/lib/db/schema'
import type { SubmitContent } from '@/lib/submit-content'
import { SeatMapExplorer } from '@/components/seat-map/seat-map-explorer'
import type { Listing, VenueMap } from '@/components/seat-map/types'

export type WizardSeatMap = { venueName: string; map: VenueMap; listings: Listing[] }

export function StepSeatMap({
  event,
  content,
  seatMap,
  selectedDate,
  onSelectDate,
  onSelectionChange,
  reserving,
  error,
}: {
  event: EventWithSchedule
  content: SubmitContent
  seatMap: WizardSeatMap
  selectedDate: string | null
  onSelectDate: (label: string) => void
  onSelectionChange: (selection: { listing: Listing; quantity: number } | null) => void
  reserving: boolean
  error: string | null
}) {
  const hasDates = event.schedule.length > 0
  const activeDate = hasDates ? selectedDate : null

  // Multi-date events keep each date's inventory separate; undated listings only
  // apply to single-date events so they never leak onto every night of a tour.
  const isMultiDate = event.schedule.length > 1
  const listings = useMemo(
    () =>
      hasDates
        ? seatMap.listings.filter((l) =>
            l.dateLabel ? l.dateLabel === activeDate : !isMultiDate,
          )
        : seatMap.listings,
    [seatMap.listings, hasDates, activeDate, isMultiDate],
  )

  const [choosingDate, setChoosingDate] = useState(hasDates && !activeDate)
  const showDatePicker = hasDates && (choosingDate || !activeDate)
  const venue = seatMap.venueName || event.country

  const pickDate = (label: string) => {
    onSelectDate(label)
    setChoosingDate(false)
  }

  const openDatePicker = () => {
    onSelectionChange(null)
    setChoosingDate(true)
  }

  if (showDatePicker) {
    return (
      <div className="flex flex-col gap-5">
        <div className="text-left">
          <h1 className="text-3xl font-medium tracking-tight sm:text-4xl">🎟️{content.steps.ticket.title}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Pick your concert date first. The seat map for that date opens next.
          </p>
        </div>

        <div className="rounded-xl bg-primary/5 p-4">
          <p className="text-sm font-bold uppercase leading-snug">{event.title}</p>
          <p className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
            <MapPin className="size-3.5 text-primary" aria-hidden="true" />
            <span className="text-sm leading-none">{countryFlag(event.country)}</span>
            {venue}
          </p>
        </div>

        <div className="flex flex-col gap-3">
          <h2 id="concert-date-heading" className="text-sm font-bold">
            Select concert date
          </h2>
          <div className="grid grid-cols-2 gap-3" role="radiogroup" aria-labelledby="concert-date-heading">
            {event.schedule.map((d) => {
              const parts = parseDateLabel(d.label)
              const active = activeDate === d.label
              return (
                <button
                  key={d.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  aria-label={d.label}
                  disabled={reserving}
                  onClick={() => pickDate(d.label)}
                  className={cn(
                    'flex min-h-24 flex-col items-center justify-center gap-1 rounded-xl border bg-card px-3 py-4 text-center transition',
                    'hover:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
                    active ? 'border-primary ring-1 ring-primary' : 'border-border',
                  )}
                >
                  {parts ? (
                    <>
                      <span className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                        {parts.monthYear}
                      </span>
                      <span className="text-2xl font-bold leading-none text-primary">{parts.day}</span>
                      <span className="text-xs text-muted-foreground">{parts.weekday}</span>
                    </>
                  ) : (
                    <span className="text-sm font-bold text-primary text-balance">{d.label}</span>
                  )}
                </button>
              )
            })}
          </div>
        </div>

        {error && (
          <p role="alert" className="rounded-xl border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
            {error}
          </p>
        )}
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-start gap-3 border-b border-border pb-3">
        {hasDates && (
          <button
            type="button"
            onClick={openDatePicker}
            disabled={reserving}
            aria-label="Back to date selection"
            className="mt-0.5 rounded-full p-1 text-foreground transition hover:bg-muted"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
          </button>
        )}
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-bold uppercase leading-snug">{event.title}</p>
          <p className="mt-0.5 truncate text-xs text-muted-foreground">
            {activeDate ? `${activeDate} · ` : ''}
            {venue}
          </p>
        </div>
        {hasDates && (
          <button
            type="button"
            onClick={openDatePicker}
            disabled={reserving}
            className="shrink-0 text-xs font-semibold text-primary underline-offset-4 hover:underline"
          >
            Change date
          </button>
        )}
      </div>

      {error && (
        <p role="alert" className="rounded-xl border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
          {error}
        </p>
      )}

      <SeatMapExplorer
        key={activeDate ?? 'all'}
        map={seatMap.map}
        listings={listings}
        onSelectionChange={onSelectionChange}
        continuing={reserving}
        stacked
      />
    </div>
  )
}

function parseDateLabel(label: string) {
  const cleaned = label.replace(/\(.*?\)/g, '').replace(/\b(mon|tue|wed|thu|fri|sat|sun)[a-z]*,?\s*/gi, '').trim()
  const date = new Date(cleaned)
  if (Number.isNaN(date.getTime()) || !/\d{4}/.test(cleaned)) return null
  return {
    monthYear: date.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }),
    day: date.getDate(),
    weekday: date.toLocaleDateString('en-US', { weekday: 'long' }),
  }
}
