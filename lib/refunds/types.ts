export type RefundFileRef = { id: string; name: string; mimeType: string }

export type VerifiedRefundOrder = {
  orderReference: string
  eventTitle: string
  currency: string
  originalAmount: number | null
  refundableAmount: number
  activeRefundReference: string | null
}

export type SubmittedRefund = {
  reference: string
  orderReference: string
  amount: number
  currency: string
  createdAt: string
  status: string
}

export type CustomerRefund = {
  reference: string
  orderReference: string
  amount: number
  currency: string
  status: string
  createdAt: string
  updatedAt: string
  refundedAt: string | null
  customerMessage: string | null
  proofOfRefund: RefundFileRef | null
}

export type RefundHistoryEntry = {
  fromStatus: string | null
  toStatus: string
  actor: string
  note: string | null
  createdAt: string
}

export type AdminRefund = {
  id: number
  reference: string
  orderReference: string
  customerName: string
  customerEmail: string
  eventTitle: string
  originalAmount: number | null
  amount: number
  currency: string
  accountNumber: string
  accountName: string
  bankName: string | null
  proofOfPayment: RefundFileRef | null
  proofOfRefund: RefundFileRef | null
  status: string
  adminNotes: string | null
  customerMessage: string | null
  verificationMethod: string
  createdAt: string
  updatedAt: string
  refundedAt: string | null
  history: RefundHistoryEntry[]
}
