import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { RevealRegion } from '../../shared/ui/skeleton/RevealRegion'
import { AsNeededBlock } from '../asNeeded/AsNeededBlock'
import { NextAppointmentCompact } from '../appointments/NextAppointmentCompact'
import { ChildRecordSection } from '../childRecord/ChildRecordSection'
import { DocumentsSection } from '../documents/DocumentsSection'
import { GrowthSection } from '../growth/GrowthSection'
import { IllnessLogSection } from '../illnessLog/IllnessLogSection'
import { RegistroCompacto } from '../supplements/RegistroCompacto'
import { CartillaSection, DaySummaryCard, MoreRows } from './ChildDetailParts'
import { ChildTodayCard } from './ChildTodayCard'

// specs/110 (T010): each section of the child's detail says it answered with data, with an error and without a connection.

const sections: [string, ReactNode][] = [
  ['ChildTodayCard', <ChildTodayCard key="s" childId="k" childName="Mateo" variant="phone" canManage />],
  ['AsNeededBlock', <AsNeededBlock key="s" subject={{ kind: 'child', childId: 'k' }} variant="phone" />],
  ['NextAppointmentCompact', <NextAppointmentCompact key="s" childId="k" variant="phone" />],
  ['RegistroCompacto supplement', <RegistroCompacto key="s" kind="supplement" childId="k" sectionId="suplementos" variant="phone" />],
  ['RegistroCompacto activity', <RegistroCompacto key="s" kind="activity" childId="k" sectionId="actividades" variant="phone" />],
  ['IllnessLogSection', <IllnessLogSection key="s" subject={{ kind: 'child', childId: 'k' }} canWrite variant="phone" />],
  ['DocumentsSection', <DocumentsSection key="s" childId="k" variant="phone" />],
  ['GrowthSection', <GrowthSection key="s" childId="k" variant="phone" />],
  ['ChildRecordSection', <ChildRecordSection key="s" childId="k" variant="phone" />],
  ['CartillaSection', <CartillaSection key="s" childId="k" canAdd variant="phone" />],
  ['DaySummaryCard', <DaySummaryCard key="s" childId="k" />],
  ['MoreRows', <MoreRows key="s" childId="k" childName="Mateo" canAdd canLink free={false} variant="phone" />],
]

/** Each path's answer in its own shape; anything else is an empty object. */
function answer(url: string): unknown {
  if (url.includes('/routines')) return { routines: [], activeCount: 0, limit: 10, paidPlan: true }
  if (url.includes('/overview')) return { childId: 'k', doses: [], activeTreatment: null }
  if (url.includes('/as-needed')) return { items: [] }
  if (url.includes('/appointments')) return { next: null, history: [], paidPlan: true }
  if (url.includes('/illness-log')) return { entries: [], canWrite: true }
  if (url.includes('/documents')) return { documents: [], canWrite: true, planAllowsAdd: true }
  if (url.includes('/growth-measurements')) return { measurements: [], canEdit: true }
  if (url.includes('/record')) return { exists: false, version: 0, canEdit: true, bloodType: null, generalNote: null, pediatrician: null, allergies: [], conditions: [], updated: null }
  if (url.includes('/vaccinations')) return { vaccinations: [] }
  if (url.includes('/vaccine-card-photos')) return { photos: [] }
  if (url.includes('/device-links')) return { links: [] }
  if (url.includes('/family')) return { members: [], invitations: [] }
  if (url.includes('/activity-types')) return { activityTypes: [] }
  if (url.includes('/accounts/')) return { id: 'a', plan: 'paid', children: [] }
  return {}
}

function show(section: ReactNode, respond: (url: string) => Promise<unknown>) {
  vi.stubGlobal('fetch', vi.fn().mockImplementation(respond))
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <RevealRegion label="Cargando" slots={[{ id: 's', track: 'main', skeleton: <i />, content: section }]}>
          {(tracks) => tracks.main}
        </RevealRegion>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

const ok = async (url: string) => ({ ok: true, status: 200, json: async () => answer(String(url)) })
const failed = async () => ({ ok: false, status: 500, json: async () => ({ message: 'no' }) })
const never = () => new Promise<never>(() => {})
const shown = (c: HTMLElement) => c.querySelector('[data-reveal="content"]')

afterEach(() => {
  onlineManager.setOnline(true)
  vi.unstubAllGlobals()
})

describe.each(sections)('%s reports to the region', (_name, section) => {
  it('not while it is still asking', async () => {
    const { container } = show(section, never)
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(shown(container)).toBeNull()
  })

  it('with its data', async () => {
    const { container } = show(section, ok)
    await waitFor(() => expect(shown(container)).not.toBeNull())
  })

  it('with an error', async () => {
    const { container } = show(section, failed)
    await waitFor(() => expect(shown(container)).not.toBeNull())
  })

  it('without a connection', async () => {
    onlineManager.setOnline(false)
    const { container } = show(section, never)
    await waitFor(() => expect(shown(container)).not.toBeNull())
  })
})
