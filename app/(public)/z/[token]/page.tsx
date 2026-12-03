import type { Metadata } from 'next'
import { ChangePortal } from '@/components/zmiany/ChangePortal'

export const metadata: Metadata = {
  title: 'Zmiana lokatorska — MARAF',
  robots: { index: false, follow: false },
}

/** /z/[token] — zmiana lokatorska dla wykonawcy (bez logowania; gate = token w API). */
export default function ChangeContractorPage({ params }: { params: { token: string } }) {
  return <ChangePortal token={params.token} />
}
