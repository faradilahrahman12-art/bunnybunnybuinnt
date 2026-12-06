import { getCustomerSession } from '@/lib/customer-session'
import { SiteHeader } from '@/components/site-header'
import { SiteFooter } from '@/components/site-footer'
import { SignInRequired } from '@/components/auth/sign-in-required'
import { OrdersDashboard } from '@/components/orders/orders-dashboard'
import { getMyOrders } from '@/app/actions/orders'
import { getMyRefunds } from '@/app/actions/refunds'
import { getEventsByType } from '@/lib/events'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'My Orders — Bunnyticket',
  description: 'View all your orders and track their progress in one place.',
}

export default async function OrdersPage() {
  const session = await getCustomerSession()
const [resaleEvents, htbEvents] = session?.user
  ? await Promise.all([
      getEventsByType('resale'),
      getEventsByType('help_to_buy'),
    ])
  : [[], []]
  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader />
      <main className="flex-1 px-4 py-8">
        {session?.user ? (
          <OrdersDashboard
  initialOrders={await getMyOrders()}
  initialRefunds={await getMyRefunds()}
  user={{ name: session.user.name, email: session.user.email }}
  resaleEvents={resaleEvents}
  htbEvents={htbEvents}
/>
        ) : (
          <SignInRequired redirectTo="/orders" />
        )}
      </main>
      <SiteFooter />
    </div>
  )
}
