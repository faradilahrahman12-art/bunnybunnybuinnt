'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { FileText, RefreshCw, Trash2, UploadCloud } from 'lucide-react'
import { REFUND_ACCEPT_ATTR } from '@/lib/refunds/constants'
import { validateRefundFile } from '@/lib/refunds/upload-client'

function formatSize(bytes: number) {
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

export function ProofUpload({
  file,
  onChange,
  error,
  onError,
  progress,
  disabled,
  label = 'Proof of Payment',
  hint = 'JPG, PNG, or PDF · up to 10 MB',
}: {
  file: File | null
  onChange: (file: File | null) => void
  error?: string
  onError: (message: string | null) => void
  progress: number | null
  disabled?: boolean
  label?: string
  hint?: string
}) {
  const inputId = useId()
  const errorId = `${inputId}-error`
  const inputRef = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)

  useEffect(() => {
    if (!file) {
      setPreviewUrl(null)
      return
    }
    const url = URL.createObjectURL(file)
    setPreviewUrl(url)
    return () => URL.revokeObjectURL(url)
  }, [file])

  function pick(next: File | undefined | null) {
    if (!next) return
    const problem = validateRefundFile(next)
    if (problem) {
      onError(problem)
      return
    }
    onError(null)
    onChange(next)
  }

  const isImage = file?.type.startsWith('image/')

  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={inputId} className="text-sm font-semibold text-foreground">
        {label}
      </label>
      <input
        ref={inputRef}
        id={inputId}
        type="file"
        accept={REFUND_ACCEPT_ATTR}
        className="sr-only"
        disabled={disabled}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? errorId : undefined}
        onChange={(event) => {
          pick(event.target.files?.[0])
          event.target.value = ''
        }}
      />

      {!file ? (
        <button
          type="button"
          disabled={disabled}
          onClick={() => inputRef.current?.click()}
          onDragOver={(event) => {
            event.preventDefault()
            setDragging(true)
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => {
            event.preventDefault()
            setDragging(false)
            pick(event.dataTransfer.files?.[0])
          }}
          className={`flex flex-col items-center gap-2 rounded-2xl border-2 border-dashed px-4 py-7 text-center transition focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-60 ${
            error
              ? 'border-destructive/60 bg-destructive/5'
              : dragging
                ? 'border-primary bg-accent'
                : 'border-input bg-muted hover:border-primary/60 hover:bg-accent/60'
          }`}
        >
          <span className="flex size-11 items-center justify-center rounded-full bg-card text-primary shadow-sm">
            <UploadCloud className="size-5" aria-hidden="true" />
          </span>
          <span className="text-sm font-semibold text-foreground">
            Tap to upload <span className="hidden font-normal text-muted-foreground sm:inline">or drag a file here</span>
          </span>
          <span className="text-xs text-muted-foreground">{hint}</span>
        </button>
      ) : (
        <div className="flex flex-col gap-3 rounded-2xl border border-border bg-muted p-3">
          <div className="flex items-center gap-3">
            {isImage && previewUrl ? (
              // eslint-disable-next-line @next/next/no-img-element -- local object URL preview
              <img src={previewUrl} alt="Selected proof preview" className="size-16 shrink-0 rounded-xl object-cover" />
            ) : (
              <span className="flex size-16 shrink-0 items-center justify-center rounded-xl bg-accent text-primary">
                <FileText className="size-7" aria-hidden="true" />
              </span>
            )}
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <p className="truncate text-sm font-semibold text-foreground">{file.name}</p>
              <p className="text-xs text-muted-foreground">{formatSize(file.size)}</p>
              {previewUrl && (
                <a
                  href={previewUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-fit text-xs font-semibold text-primary underline-offset-2 hover:underline"
                >
                  Open preview
                </a>
              )}
            </div>
          </div>

          {progress !== null && (
            <div className="h-1.5 overflow-hidden rounded-full bg-border" role="progressbar" aria-label="Upload progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)}>
              <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${Math.round(progress * 100)}%` }} />
            </div>
          )}

          <div className="flex gap-2">
            <button
              type="button"
              disabled={disabled}
              onClick={() => inputRef.current?.click()}
              className="flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg border border-border bg-card text-xs font-semibold text-foreground transition hover:border-primary/50 disabled:opacity-60"
            >
              <RefreshCw className="size-3.5" aria-hidden="true" />
              Replace
            </button>
            <button
              type="button"
              disabled={disabled}
              onClick={() => onChange(null)}
              className="flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg border border-border bg-card text-xs font-semibold text-destructive transition hover:border-destructive/50 disabled:opacity-60"
            >
              <Trash2 className="size-3.5" aria-hidden="true" />
              Remove
            </button>
          </div>
        </div>
      )}

      {error && (
        <p id={errorId} role="alert" className="text-xs font-medium text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}
