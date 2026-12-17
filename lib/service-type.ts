const SERVICE_TYPE_LABELS: Record<string, string> = {
  resale: 'Resale Ticket',
  help_to_buy: 'Help to Buy (HTB)',
}

export const SERVICE_TYPE_UNAVAILABLE = 'Service Type Unavailable'

export function serviceTypeLabel(serviceType: string | null | undefined): string {
  if (!serviceType) return SERVICE_TYPE_UNAVAILABLE
  return SERVICE_TYPE_LABELS[serviceType] ?? SERVICE_TYPE_UNAVAILABLE
}
