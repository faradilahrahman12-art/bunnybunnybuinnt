'use client'

import { Dialog } from '@base-ui/react/dialog'
import { SearchX } from 'lucide-react'

export function InvalidOrderDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Dialog.Root open={open} onOpenChange={(next) => !next && onClose()}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-50 bg-foreground/40 backdrop-blur-sm transition-opacity data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
        <Dialog.Popup className="refund-theme fixed left-1/2 top-1/2 z-50 flex w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-4 rounded-3xl bg-card p-6 text-center shadow-2xl shadow-primary/20 transition data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0">
          <span className="flex size-14 items-center justify-center rounded-full bg-accent text-primary">
            <SearchX className="size-7" aria-hidden="true" />
          </span>
          <div className="flex flex-col gap-2">
            <Dialog.Title className="text-lg font-extrabold text-foreground">Invalid Order ID</Dialog.Title>
            <Dialog.Description className="text-sm leading-relaxed text-muted-foreground">
              The Order ID you entered could not be found. Please check your order confirmation and try again.
            </Dialog.Description>
          </div>
          <Dialog.Close className="h-11 w-full rounded-xl bg-primary text-sm font-bold text-primary-foreground transition hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
            Try again
          </Dialog.Close>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
