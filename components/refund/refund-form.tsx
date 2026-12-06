'use client'

import { useState, type FormEvent, type KeyboardEvent } from 'react'
import { CheckCircle2, Loader2, Lock, MailCheck } from 'lucide-react'
import { confirmRefundCode, lookupRefundOrder, submitRefundRequest } from '@/app/actions/refunds'
import { formatRefundMoney } from '@/lib/refunds/constants'
import { uploadRefundFile } from '@/lib/refunds/upload-client'
import type { SubmittedRefund, VerifiedRefundOrder } from '@/lib/refunds/types'
import { InvalidOrderDialog } from '@/components/refund/invalid-order-dialog'
import { ProofUpload } from '@/components/refund/proof-upload'

type Verify =
  | { step: 'idle' }
  | { step: 'checking' }
  | { step: 'code'; challenge: string; maskedEmail: string }
  | { step: 'verified'; token: string; order: VerifiedRefundOrder }

type Field = 'orderId' | 'code' | 'amount' | 'bankName' | 'accountNumber' | 'accountName' | 'proof' | 'confirm' | 'form'

const inputClass =
  'h-12 w-full min-w-0 rounded-xl border border-input bg-card px-3.5 text-base text-foreground outline-none transition placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40 disabled:cursor-not-allowed disabled:bg-muted disabled:opacity-70 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/15'

function isComposing(event: KeyboardEvent) {
  return event.nativeEvent.isComposing || event.keyCode === 229
}

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null
  return (
    <p id={id} role="alert" className="text-xs font-medium text-destructive">
      {message}
    </p>
  )
}

export function RefundForm({ onSubmitted }: { onSubmitted: (refund: SubmittedRefund) => void }) {
  const [orderId, setOrderId] = useState('')
  const [verify, setVerify] = useState<Verify>({ step: 'idle' })
  const [code, setCode] = useState('')
  const [confirmingCode, setConfirmingCode] = useState(false)
  const [invalidOpen, setInvalidOpen] = useState(false)

  const [amount, setAmount] = useState('')
  const [bankName, setBankName] = useState('')
  const [accountNumber, setAccountNumber] = useState('')
  const [accountName, setAccountName] = useState('')
  const [proof, setProof] = useState<File | null>(null)
  const [confirmed, setConfirmed] = useState(false)

  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({})
  const [submitting, setSubmitting] = useState(false)
  const [progress, setProgress] = useState<number | null>(null)

  const verified = verify.step === 'verified' ? verify : null
  const blockedByActiveRefund = Boolean(verified?.order.activeRefundReference)

  function setError(field: Field, message: string | null) {
    setErrors((prev) => {
      const next = { ...prev }
      if (message) next[field] = message
      else delete next[field]
      return next
    })
  }

  async function runLookup() {
    if (!orderId.trim()) {
      setError('orderId', 'Enter your Order ID.')
      return
    }
    setError('orderId', null)
    setError('code', null)
    setCode('')
    setVerify({ step: 'checking' })
    try {
      const result = await lookupRefundOrder(orderId)
      if (result.status === 'invalid') {
        setVerify({ step: 'idle' })
        setInvalidOpen(true)
      } else if (result.status === 'error') {
        setVerify({ step: 'idle' })
        setError('orderId', result.message)
      } else if (result.status === 'code_sent') {
        setVerify({ step: 'code', challenge: result.challenge, maskedEmail: result.maskedEmail })
      } else {
        setVerify({ step: 'verified', token: result.token, order: result.order })
      }
    } catch {
      setVerify({ step: 'idle' })
      setError('orderId', 'Something went wrong. Please try again.')
    }
  }

  async function runConfirmCode() {
    if (verify.step !== 'code') return
    if (!/^\d{6}$/.test(code)) {
      setError('code', 'Enter the 6-digit code from your email.')
      return
    }
    setConfirmingCode(true)
    try {
      const result = await confirmRefundCode(verify.challenge, code)
      if ('error' in result) setError('code', result.error)
      else {
        setError('code', null)
        setVerify({ step: 'verified', token: result.token, order: result.order })
      }
    } catch {
      setError('code', 'Something went wrong. Please try again.')
    } finally {
      setConfirmingCode(false)
    }
  }

  function resetVerification() {
    setVerify({ step: 'idle' })
    setCode('')
    setError('code', null)
  }

  function validate() {
    const next: Partial<Record<Field, string>> = {}
    if (!verified) next.orderId = 'Verify your Order ID before submitting.'
    const amountValue = Number(amount.replace(/,/g, ''))
    if (!/^\d{1,8}(\.\d{1,2})?$/.test(amount.replace(/,/g, '').trim()) || amountValue <= 0) {
      next.amount = 'Enter a valid amount, e.g. 1500 or 1500.50.'
    } else if (verified && amountValue > verified.order.refundableAmount) {
      next.amount = `The maximum refundable amount is ${formatRefundMoney(verified.order.refundableAmount, verified.order.currency)}.`
    }
    if (!/^[\p{L}\p{M}\p{N} .,&'()-]{2,80}$/u.test(bankName.trim())) {
      next.bankName = 'Enter your bank or e-wallet name, e.g. BDO or GCash.'
    }
    if (!/^[A-Za-z0-9]{4,34}$/.test(accountNumber.replace(/[\s-]/g, ''))) {
      next.accountNumber = 'Enter a valid account number (digits or letters only).'
    }
    if (!/^[\p{L}\p{M} .,'-]{2,100}$/u.test(accountName.trim())) {
      next.accountName = 'Enter the account name exactly as registered.'
    }
    if (!proof) next.proof = 'Upload your proof of payment.'
    if (!confirmed) next.confirm = 'Please confirm that your information is accurate.'
    setErrors(next)
    return Object.keys(next).length === 0
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (submitting || !validate() || !verified || !proof) return

    setSubmitting(true)
    try {
      const proofFileId = await uploadRefundFile(proof, { kind: 'payment_proof', token: verified.token }, setProgress)
      const result = await submitRefundRequest({
        token: verified.token,
        proofFileId,
        amount,
        bankName,
        accountNumber,
        accountName,
        confirmed,
      })
      if ('refund' in result) {
        onSubmitted(result.refund)
        window.scrollTo({ top: 0, behavior: 'smooth' })
        return
      }
      const field = (result.field as Field | undefined) ?? 'form'
      if (field === 'orderId') resetVerification()
      setError(field, result.error)
      setProgress(null)
    } catch (error) {
      setError('proof', error instanceof Error ? error.message : 'Upload failed. Please try again.')
      setProgress(null)
    } finally {
      setSubmitting(false)
    }
  }

  const checking = verify.step === 'checking'

  return (
    <>
      <form
        onSubmit={handleSubmit}
        noValidate
        className="refund-rise flex w-full flex-col gap-5 rounded-3xl border border-border bg-card p-5 shadow-xl shadow-primary/10 sm:p-8"
      >
        {/* Order ID + verification */}
        <div className="flex flex-col gap-2">
          <label htmlFor="refund-order-id" className="text-sm font-semibold text-foreground">
            Order ID
          </label>
          <div className="flex gap-2">
            <input
              id="refund-order-id"
              value={orderId}
              onChange={(event) => {
                setOrderId(event.target.value.toUpperCase())
                if (verify.step !== 'idle' && verify.step !== 'checking') resetVerification()
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !isComposing(event)) {
                  event.preventDefault()
                  if (!verified) runLookup()
                }
              }}
              placeholder="e.g. NP-7KQ2XM"
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              maxLength={40}
              readOnly={Boolean(verified)}
              aria-invalid={Boolean(errors.orderId)}
              aria-describedby={errors.orderId ? 'refund-order-id-error' : undefined}
              className={`${inputClass} font-semibold tracking-wide`}
            />
            {verified ? (
              <button
                type="button"
                onClick={() => {
                  resetVerification()
                  setOrderId('')
                }}
                className="h-12 shrink-0 rounded-xl border border-border px-4 text-sm font-semibold text-primary transition hover:bg-accent"
              >
                Change
              </button>
            ) : (
              <button
                type="button"
                onClick={runLookup}
                disabled={checking}
                className="flex h-12 shrink-0 items-center gap-1.5 rounded-xl bg-accent px-4 text-sm font-bold text-accent-foreground transition hover:bg-accent/70 disabled:opacity-70"
              >
                {checking && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
                {checking ? 'Checking' : 'Verify'}
              </button>
            )}
          </div>
          <FieldError id="refund-order-id-error" message={errors.orderId} />

          {verify.step === 'code' && (
            <div className="flex flex-col gap-3 rounded-2xl bg-accent/60 p-4" aria-live="polite">
              <p className="flex items-start gap-2 text-sm leading-relaxed text-foreground">
                <MailCheck className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
                <span>
                  We sent a 6-digit code to <strong className="font-semibold">{verify.maskedEmail}</strong>, the email on this order.
                </span>
              </p>
              <label htmlFor="refund-code" className="sr-only">
                Verification code
              </label>
              <div className="flex gap-2">
                <input
                  id="refund-code"
                  value={code}
                  onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' && !isComposing(event)) {
                      event.preventDefault()
                      runConfirmCode()
                    }
                  }}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  placeholder="6-digit code"
                  aria-invalid={Boolean(errors.code)}
                  aria-describedby={errors.code ? 'refund-code-error' : undefined}
                  className={`${inputClass} text-center font-bold tracking-[0.4em]`}
                />
                <button
                  type="button"
                  onClick={runConfirmCode}
                  disabled={confirmingCode}
                  className="flex h-12 shrink-0 items-center gap-1.5 rounded-xl bg-primary px-4 text-sm font-bold text-primary-foreground transition hover:bg-primary/90 disabled:opacity-70"
                >
                  {confirmingCode && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
                  Confirm
                </button>
              </div>
              <FieldError id="refund-code-error" message={errors.code} />
              <button type="button" onClick={runLookup} className="w-fit text-xs font-semibold text-primary underline-offset-2 hover:underline">
                Resend code
              </button>
            </div>
          )}

          {verified && (
            <div className="flex flex-col gap-1 rounded-2xl bg-accent/60 p-4" aria-live="polite">
              <p className="flex items-center gap-2 text-sm font-semibold text-foreground">
                <CheckCircle2 className="size-4 text-primary" aria-hidden="true" />
                Order verified
              </p>
              <p className="text-pretty text-sm leading-relaxed text-muted-foreground">{verified.order.eventTitle}</p>
              {blockedByActiveRefund ? (
                <p className="text-sm font-medium leading-relaxed text-destructive">
                  A refund request ({verified.order.activeRefundReference}) is already in progress for this order. You can track it on your dashboard.
                </p>
              ) : verified.order.originalAmount === null ? (
                <p className="text-sm font-medium leading-relaxed text-destructive">
                  This order has no recorded payment amount. Please contact support for a refund.
                </p>
              ) : (
                <p className="text-sm text-muted-foreground">
                  Refundable up to{' '}
                  <strong className="font-bold text-primary">
                    {formatRefundMoney(verified.order.refundableAmount, verified.order.currency)}
                  </strong>
                </p>
              )}
            </div>
          )}
        </div>

        {/* Amount */}
        <div className="flex flex-col gap-2">
          <label htmlFor="refund-amount" className="text-sm font-semibold text-foreground">
            Refund Amount
          </label>
          <div className="relative">
            <span className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-base font-semibold text-muted-foreground" aria-hidden="true">
              {verified?.order.currency === 'PHP' || !verified ? '₱' : verified.order.currency}
            </span>
            <input
              id="refund-amount"
              value={amount}
              onChange={(event) => setAmount(event.target.value.replace(/[^\d.,]/g, ''))}
              inputMode="decimal"
              placeholder="0.00"
              autoComplete="off"
              aria-invalid={Boolean(errors.amount)}
              aria-describedby={errors.amount ? 'refund-amount-error' : undefined}
              className={`${inputClass} pl-8`}
            />
          </div>
          <FieldError id="refund-amount-error" message={errors.amount} />
        </div>

        {/* Bank name */}
        <div className="flex flex-col gap-2">
          <label htmlFor="refund-bank-name" className="text-sm font-semibold text-foreground">
            Bank Name
          </label>
          <input
            id="refund-bank-name"
            value={bankName}
            onChange={(event) => setBankName(event.target.value.slice(0, 80))}
            placeholder="e.g. BDO, BPI, GCash, Maya"
            autoComplete="off"
            aria-invalid={Boolean(errors.bankName)}
            aria-describedby={errors.bankName ? 'refund-bank-name-error' : undefined}
            className={inputClass}
          />
          <FieldError id="refund-bank-name-error" message={errors.bankName} />
        </div>

        {/* Account number */}
        <div className="flex flex-col gap-2">
          <label htmlFor="refund-account-number" className="text-sm font-semibold text-foreground">
            Account Number
          </label>
          <input
            id="refund-account-number"
            value={accountNumber}
            onChange={(event) => setAccountNumber(event.target.value.replace(/[^A-Za-z0-9\s-]/g, '').slice(0, 40))}
            inputMode="numeric"
            placeholder="Bank or e-wallet account number"
            autoComplete="off"
            aria-invalid={Boolean(errors.accountNumber)}
            aria-describedby={errors.accountNumber ? 'refund-account-number-error' : undefined}
            className={inputClass}
          />
          <FieldError id="refund-account-number-error" message={errors.accountNumber} />
        </div>

        {/* Account name */}
        <div className="flex flex-col gap-2">
          <label htmlFor="refund-account-name" className="text-sm font-semibold text-foreground">
            Account Name
          </label>
          <input
            id="refund-account-name"
            value={accountName}
            onChange={(event) => setAccountName(event.target.value.slice(0, 100))}
            placeholder="Name registered to the account"
            autoComplete="name"
            aria-invalid={Boolean(errors.accountName)}
            aria-describedby={errors.accountName ? 'refund-account-name-error' : 'refund-account-name-hint'}
            className={inputClass}
          />
          {errors.accountName ? (
            <FieldError id="refund-account-name-error" message={errors.accountName} />
          ) : (
            <p id="refund-account-name-hint" className="text-xs text-muted-foreground">
              Must match the name registered to the account number above.
            </p>
          )}
        </div>

        <ProofUpload
          file={proof}
          onChange={(file) => {
            setProof(file)
            setError('proof', null)
          }}
          error={errors.proof}
          onError={(message) => setError('proof', message)}
          progress={submitting ? progress : null}
          disabled={submitting}
        />

        {/* Confirmation */}
        <div className="flex flex-col gap-2">
          <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-border p-4 transition has-[:checked]:border-primary/50 has-[:checked]:bg-accent/50">
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(event) => {
                setConfirmed(event.target.checked)
                if (event.target.checked) setError('confirm', null)
              }}
              aria-invalid={Boolean(errors.confirm)}
              aria-describedby={errors.confirm ? 'refund-confirm-error' : undefined}
              className="mt-0.5 size-5 shrink-0 cursor-pointer accent-primary"
            />
            <span className="text-sm leading-relaxed text-foreground">
              I confirm that the information I provided is accurate and that the refund will be sent to the account above.
            </span>
          </label>
          <FieldError id="refund-confirm-error" message={errors.confirm} />
        </div>

        {errors.form && (
          <p role="alert" className="rounded-xl bg-destructive/10 px-4 py-3 text-sm font-medium text-destructive">
            {errors.form}
          </p>
        )}

        <button
          type="submit"
          disabled={submitting || blockedByActiveRefund}
          className="flex h-13 items-center justify-center gap-2 rounded-xl bg-primary text-base font-bold text-primary-foreground shadow-lg shadow-primary/25 transition hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {submitting ? (
            <>
              <Loader2 className="size-5 animate-spin" aria-hidden="true" />
              {progress !== null && progress < 1 ? `Uploading ${Math.round(progress * 100)}%` : 'Submitting'}
            </>
          ) : (
            <>
              <Lock className="size-4" aria-hidden="true" />
              Submit Refund Request
            </>
          )}
        </button>
      </form>

      <InvalidOrderDialog open={invalidOpen} onClose={() => setInvalidOpen(false)} />
    </>
  )
}
