
import { AdminLogin } from '@/components/admin/admin-login'
import { AdminDashboard } from '@/components/admin/admin-dashboard'
import { getAdminAccount } from '@/lib/admin-auth'
import { getAllEvents } from '@/lib/events'
import { getSubmitContent } from '@/lib/settings'
import { getQrphMerchants } from '@/lib/qrph'
import { getReviews } from '@/lib/reviews'
import { getAllOrders } from '@/app/actions/orders'
import { getAllUsers } from '@/app/actions/users'
import { getAdminRefunds } from '@/app/actions/refunds'

export const metadata = {
  title: 'Admin — Bunnyticket',
}

export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; new?: string; section?: string }>
}) {
  const account = await getAdminAccount()
  
if (!account) {
  return <AdminLogin />
}

  const [events, orders, submitContent, merchants, reviews, users, refunds] = await Promise.all([
    getAllEvents(),
    getAllOrders(),
    getSubmitContent(),
    getQrphMerchants({ includeInactive: true }),
    getReviews({ includeHidden: true }),
    getAllUsers(),
    getAdminRefunds().catch((error) => {
      console.error('Failed to load refund requests', error)
      return []
    }),
  ])
  const sp = await searchParams
  const initialTab = sp.tab === 'help_to_buy' ? 'help_to_buy' : 'resale'
  const initialSection =
    sp.section === 'orders'
      ? 'orders'
      : sp.section === 'submit'
        ? 'submit'
        : sp.section === 'qrph'
          ? 'qrph'
          : sp.section === 'reviews'
            ? 'reviews'
            : sp.section === 'users'
              ? 'users'
              : 'events'
  return (
    <AdminDashboard
      account={account}
      events={events}
      orders={orders}
      refunds={refunds}
      submitContent={submitContent}
      merchants={merchants}
      reviews={reviews}
      users={users}
      initialTab={initialTab}
      initialSection={initialSection}
      initialAdding={sp.new === '1'}
    />
  )
}
