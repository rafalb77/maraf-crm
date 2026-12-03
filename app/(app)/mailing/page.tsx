import { prisma } from '@/lib/prisma'
import { MailComposer } from '@/components/mailing/MailComposer'
import { CONTRACT_STAGE_ORDER, type ContractType } from '@/lib/types'

export default async function MailingPage() {
  const clients = await prisma.client.findMany({
    where: { email: { not: null } },
    orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
  })

  // Filtr „Podpisana umowa": dla każdego aktywnego dealu bierzemy NAJDALSZY
  // podpisany etap (REZERWACYJNA → DEWELOPERSKA → PRZENIESIENIA) i przypisujemy go
  // wszystkim stronom umowy (klient główny + współkupujący). Źródło: oś etapów
  // ContractStage, a dla umów bez wpisów na osi (legacy/import) — Contract.type+status.
  const contracts = await prisma.contract.findMany({
    where: { status: { notIn: ['ROZWIAZANA', 'ANULOWANA'] } },
    select: {
      type: true,
      status: true,
      clientId: true,
      contractClients: { select: { clientId: true } },
      stages: { select: { stage: true, status: true } },
    },
  })
  const signedStagesByClient: Record<string, ContractType[]> = {}
  for (const c of contracts) {
    const signed = new Set<string>(
      c.stages.filter((s) => s.status === 'PODPISANA').map((s) => s.stage),
    )
    if (c.status === 'PODPISANA') signed.add(c.type)
    const furthest = [...CONTRACT_STAGE_ORDER].reverse().find((s) => signed.has(s))
    if (!furthest) continue
    for (const id of new Set([c.clientId, ...c.contractClients.map((cc) => cc.clientId)])) {
      const list = (signedStagesByClient[id] ??= [])
      if (!list.includes(furthest)) list.push(furthest)
    }
  }

  return (
    <div className="p-4 sm:p-6 lg:p-8">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">Mailing</h1>
        <p className="text-gray-500 text-sm mt-1">Wyślij wiadomość do klientów bezpośrednio z systemu</p>
      </div>
      <MailComposer clients={clients} signedStagesByClient={signedStagesByClient} />
    </div>
  )
}
