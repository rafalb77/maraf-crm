import { prisma } from '@/lib/prisma'
import Link from 'next/link'
import { ChangeForm } from '@/components/zmiany/ChangeForm'

export default async function NewChangePage({
  searchParams,
}: {
  searchParams: { clientId?: string; unitId?: string }
}) {
  const [clients, units, clientUnits] = await Promise.all([
    prisma.client.findMany({
      orderBy: { lastName: 'asc' },
      select: { id: true, firstName: true, lastName: true, freeChangesLimit: true, freeChangesNote: true },
    }),
    prisma.unit.findMany({ orderBy: { number: 'asc' }, select: { id: true, number: true } }),
    prisma.clientUnit.findMany({ select: { clientId: true, unitId: true } }),
  ])

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-3xl">
      <div className="flex items-center gap-2 text-sm text-gray-500 mb-1">
        <Link href="/zmiany" className="hover:text-blue-600">
          Zmiany lokatorskie
        </Link>
        <span>/</span>
        <span>Nowa</span>
      </div>
      <h1 className="text-2xl font-bold text-gray-900 mb-6">Nowa zmiana lokatorska</h1>
      <ChangeForm
        clients={clients.map((c) => ({
          id: c.id,
          name: `${c.lastName} ${c.firstName}`,
          hasPool: c.freeChangesLimit != null || !!c.freeChangesNote,
        }))}
        units={units}
        clientUnits={clientUnits}
        defaultClientId={searchParams.clientId}
        defaultUnitId={searchParams.unitId}
      />
    </div>
  )
}
