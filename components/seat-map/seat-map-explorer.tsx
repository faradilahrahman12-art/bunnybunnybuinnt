'use client'

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { BadgeCheck, ChevronLeft, SlidersHorizontal } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { FiltersSheet, type PriceRange } from './filters-sheet'
import { ListingCard } from './listing-card'
import { ListingsSheet } from './listings-sheet'
import { QuantityPicker } from './quantity-picker'
import { VenueMap, type SectionSummary } from './venue-map'
import {
  ALL_IN_PRICING_NOTE,
  formatMoney,
  isCustomerVisible,
  orderTotal,
  sectionName,
  type Listing,
  type SortOrder,
  type VenueMap as VenueMapData,
} from './types'

type Props = {
  map: VenueMapData
  listings: Listing[]
  onContinue?: (listing: Listing, quantity: number) => void
  continuing?: boolean
  /** Reports the current pick so a parent-owned button can continue instead of the inline one. */
  onSelectionChange?: (selection: { listing: Listing; quantity: number } | null) => void
  /** Single-column layout for narrow containers such as the Submit Wizard. */
  stacked?: boolean
}

const DEFAULT_QUANTITY = 1
const MOBILE_QUERY = '(max-width: 1023px)'

function subscribeToMobile(onChange: () => void) {
  const query = window.matchMedia(MOBILE_QUERY)
  query.addEventListener('change', onChange)
  return () => query.removeEventListener('change', onChange)
}

function useIsMobile() {
  return useSyncExternalStore(
    subscribeToMobile,
    () => window.matchMedia(MOBILE_QUERY).matches,
    () => false,
  )
}

export function SeatMapExplorer({
  map,
  listings,
  onContinue,
  continuing = false,
  onSelectionChange,
  stacked = false,
}: Props) {
  const [quantity, setQuantity] = useState<number | null>(null)
  const [pickerOpen, setPickerOpen] = useState(true)
  const [sort, setSort] = useState<SortOrder>('price-asc')
  const [selectedSection, setSelectedSection] = useState<string | null>(null)
  const [selectedListingId, setSelectedListingId] = useState<string | null>(null)
  const [sheetOpen, setSheetOpen] = useState(false)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [priceFilter, setPriceFilter] = useState<PriceRange | null>(null)
  const isMobile = useIsMobile()
  const closeFilters = useCallback(() => setFiltersOpen(false), [])
  const closePicker = useCallback(() => setPickerOpen(false), [])
  const closeSheet = useCallback(() => setSheetOpen(false), [])

  const effectiveQuantity = quantity ?? DEFAULT_QUANTITY

  const soldOutSections = useMemo(() => {
    const visibleCodes = new Set(listings.filter(isCustomerVisible).map((l) => l.sectionCode))
    return new Set(
      listings
        .filter((l) => l.status !== 'hidden' && !visibleCodes.has(l.sectionCode))
        .map((l) => l.sectionCode),
    )
  }, [listings])

  const eligible = useMemo(
    () => listings.filter((listing) => isCustomerVisible(listing) && listing.available >= effectiveQuantity),
    [listings, effectiveQuantity],
  )

  const summaries = useMemo(() => {
    const result = new Map<string, SectionSummary>()
    for (const listing of eligible) {
      const current = result.get(listing.sectionCode)
      result.set(listing.sectionCode, {
        minPrice: current ? Math.min(current.minPrice, listing.price) : listing.price,
        available: (current?.available ?? 0) + listing.available,
        currency: listing.currency,
      })
    }
    return result
  }, [eligible])

  const activeSection = selectedSection && summaries.has(selectedSection) ? selectedSection : null

  const priceBounds = useMemo<PriceRange>(() => {
    if (eligible.length === 0) return [0, 0]
    const prices = eligible.map((l) => l.price)
    return [Math.min(...prices), Math.max(...prices)]
  }, [eligible])

  const priceRange: PriceRange = priceFilter
    ? [
        Math.min(Math.max(priceFilter[0], priceBounds[0]), priceBounds[1]),
        Math.max(Math.min(priceFilter[1], priceBounds[1]), priceBounds[0]),
      ]
    : priceBounds

  const priceMatched = useMemo(
    () => eligible.filter((l) => l.price >= priceRange[0] && l.price <= priceRange[1]),
    [eligible, priceRange[0], priceRange[1]], // eslint-disable-line react-hooks/exhaustive-deps
  )

  const visible = useMemo(() => {
    const filtered = activeSection ? priceMatched.filter((l) => l.sectionCode === activeSection) : priceMatched
    return [...filtered].sort((a, b) => {
      if (sort === 'price-desc') return b.price - a.price
      if (sort === 'section') return a.sectionCode.localeCompare(b.sectionCode, undefined, { numeric: true })
      return a.price - b.price
    })
  }, [priceMatched, activeSection, sort])

  const currency = listings[0]?.currency ?? 'PHP'

  const selectedListing = quantity ? (eligible.find((listing) => listing.id === selectedListingId) ?? null) : null

  useEffect(() => {
    onSelectionChange?.(selectedListing && quantity ? { listing: selectedListing, quantity } : null)
  }, [selectedListing, quantity, onSelectionChange])

  function confirmQuantity(next: number) {
    setQuantity(next)
    setPickerOpen(false)
    const stillFits = eligible.find((l) => l.id === selectedListingId && l.available >= next)
    if (!stillFits) setSelectedListingId(null)
  }

  function chooseSection(code: string | null) {
    setSelectedSection(code)
    if (selectedListing && selectedListing.sectionCode !== code) setSelectedListingId(null)
    if (code && isMobile) setSheetOpen(true)
  }

  function chooseListing(listing: Listing) {
    const isSame = listing.id === selectedListingId
    setSelectedListingId(isSame ? null : listing.id)
    if (!isSame) setSelectedSection(listing.sectionCode)
  }

  const ticketsLabel = `${effectiveQuantity} ${effectiveQuantity === 1 ? 'ticket' : 'tickets'}`

  const listingItems =
    visible.length === 0 ? (
      <li className="rounded-2xl border border-dashed p-6 text-center text-sm text-muted-foreground">
        No seats together for {ticketsLabel}. Try fewer tickets.
      </li>
    ) : (
      visible.map((listing) => (
        <li key={listing.id}>
          <ListingCard
            listing={listing}
            quantity={effectiveQuantity}
            selected={listing.id === selectedListingId}
            onSelect={() => chooseListing(listing)}
          />
        </li>
      ))
    )

  const selectionSummary =
    selectedListing && quantity ? (
      <div className="min-w-0">
        <p className="truncate text-sm font-semibold">
          {sectionName(selectedListing.sectionCode)}
          {selectedListing.row ? ` · Row ${selectedListing.row}` : ''} · {quantity} ×{' '}
          {formatMoney(selectedListing.price, selectedListing.currency)}
        </p>
        <p className="text-lg font-bold">
          Total {formatMoney(orderTotal(selectedListing.price, quantity), selectedListing.currency)}
        </p>
      </div>
    ) : null

  return (
    <div
      className={
        stacked
          ? 'flex flex-col gap-4'
          : 'flex flex-col gap-4 lg:grid lg:h-[calc(100dvh-12rem)] lg:min-h-[600px] lg:grid-cols-[minmax(0,1fr)_400px]'
      }
    >
      <div
        className={cn(
          'relative overflow-hidden rounded-2xl',
          !stacked && 'w-full aspect-(--map-ratio) min-h-64 max-h-[68dvh] lg:h-full lg:max-h-none lg:aspect-auto',
          stacked &&
            'self-center w-[min(412.19px,calc(100%+2rem))] aspect-[412.19/414.18] rounded-none sm:w-[min(100%,max(412.19px,calc(100dvh-12rem)))] sm:rounded-2xl',
        )}
        style={{ '--map-ratio': `${map.viewBox.width} / ${map.viewBox.height}` } as React.CSSProperties}
      >
        <VenueMap
          map={map}
          summaries={quantity ? summaries : new Map()}
          soldOutCodes={soldOutSections}
          selectedCode={activeSection}
          onSelect={chooseSection}
        />

        {!quantity && <div className="pointer-events-none absolute inset-0 bg-background/50" aria-hidden="true" />}
      </div>

      {pickerOpen && (
        <QuantityPicker
          initial={effectiveQuantity}
          onConfirm={confirmQuantity}
          onClose={quantity ? closePicker : undefined}
        />
      )}

      <div className={cn('flex items-center justify-end gap-2', !quantity && 'pointer-events-none opacity-50')}>
        <button
          type="button"
          onClick={() => setFiltersOpen(true)}
          aria-label="Open filters"
          className="grid size-9 place-items-center rounded-lg border border-primary/40 bg-primary/10 text-primary transition hover:bg-primary/20"
        >
          <SlidersHorizontal className="size-4" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={() => setPickerOpen(true)}
          aria-label={`${ticketsLabel} selected. Change number of tickets`}
          className="h-9 rounded-lg border border-primary/40 bg-primary/10 px-3 text-sm font-semibold text-primary transition hover:bg-primary/20"
        >
          {ticketsLabel}
        </button>
      </div>

      <aside
        className={cn(
          'flex min-h-0 flex-col overflow-hidden rounded-2xl border bg-card transition-opacity',
          !quantity && 'pointer-events-none opacity-50',
        )}
        aria-label="Available tickets"
        aria-hidden={!quantity}
      >
        <div className="flex items-center justify-between gap-2 border-b px-3 py-2.5">
          {activeSection ? (
            <button
              type="button"
              onClick={() => chooseSection(null)}
              className="flex items-center gap-1 rounded-md px-1 py-1 text-sm font-bold hover:text-primary"
            >
              <ChevronLeft className="size-4" aria-hidden="true" />
              {sectionName(activeSection)}
              <span className="sr-only">, show all sections</span>
            </button>
          ) : (
            <p className="px-1 text-sm font-bold">All sections</p>
          )}
          <span className="text-xs text-muted-foreground" aria-live="polite">
            {visible.length} {visible.length === 1 ? 'listing' : 'listings'}
          </span>
        </div>

        <ul
          className={
            stacked
              ? 'flex max-h-[420px] flex-col gap-2 overflow-y-auto p-3'
              : 'flex max-h-[60vh] flex-col gap-2 overflow-y-auto p-3 lg:max-h-none lg:flex-1'
          }
        >
          {listingItems}
        </ul>
        <p className="px-4 pb-2 text-center text-xs text-muted-foreground" aria-live="polite">
          Showing {visible.length} of {eligible.length}
        </p>

        <div className="flex flex-col gap-3 border-t bg-muted/40 p-4">
          {selectedListing && quantity ? (
            <div className="flex items-center justify-between gap-3">
              {selectionSummary}
              {!onSelectionChange && (
                <Button
                  disabled={!onContinue || continuing}
                  title={onContinue ? undefined : 'Preview only'}
                  onClick={() => onContinue?.(selectedListing, quantity)}
                >
                  {continuing ? 'Reserving…' : 'Continue'}
                </Button>
              )}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">Tap a highlighted section on the map or pick a listing.</p>
          )}
          <p className="flex items-center gap-1.5 text-xs font-medium text-primary">
            <BadgeCheck className="size-4 shrink-0" aria-hidden="true" />
            {ALL_IN_PRICING_NOTE}
          </p>
        </div>
      </aside>

      <ListingsSheet
        open={sheetOpen && isMobile && Boolean(activeSection) && Boolean(quantity)}
        title={activeSection ? sectionName(activeSection) : 'Listings'}
        subtitle={`${visible.length} ${visible.length === 1 ? 'listing' : 'listings'} for ${ticketsLabel}`}
        onClose={closeSheet}
        footer={
          <div className="flex flex-col gap-3">
            {selectionSummary ?? (
              <p className="text-sm text-muted-foreground">Pick a listing to see your total.</p>
            )}
            {onSelectionChange ? (
              <Button className="w-full" disabled={!selectedListing} onClick={closeSheet}>
                Confirm seats
              </Button>
            ) : (
              <Button
                className="w-full"
                disabled={!selectedListing || !onContinue || continuing}
                title={onContinue ? undefined : 'Preview only'}
                onClick={() => selectedListing && quantity && onContinue?.(selectedListing, quantity)}
              >
                {continuing ? 'Reserving…' : 'Continue'}
              </Button>
            )}
            <p className="flex items-center gap-1.5 text-xs font-medium text-primary">
              <BadgeCheck className="size-4 shrink-0" aria-hidden="true" />
              {ALL_IN_PRICING_NOTE}
            </p>
          </div>
        }
      >
        <ul className="flex flex-col gap-2">{listingItems}</ul>
      </ListingsSheet>

      <FiltersSheet
        open={filtersOpen && Boolean(quantity)}
        onClose={closeFilters}
        quantity={effectiveQuantity}
        onQuantityChange={confirmQuantity}
        priceBounds={priceBounds}
        priceRange={priceRange}
        onPriceRangeChange={setPriceFilter}
        currency={currency}
        sort={sort}
        onSortChange={setSort}
        resultCount={priceMatched.length}
      />
    </div>
  )
}
