import { render } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { account } from '../medicineCabinet/cabinet.test-utils'
import type { IllnessEntry, IllnessList } from './types'

export { account, stubApi, stubWeb, bodyOf, callsOf } from '../medicineCabinet/cabinet.test-utils'

// Fixtures for the illness log's tests (specs/082).

export const mateo = { id: 'child-1', firstName: 'Mateo', lastName: 'Morales', birthDate: '2024-06-10', height: 85, weight: 12 }
export const owner = account({ children: [mateo] })
export const caregiver = account({
  id: 'r1',
  firstName: 'Rosa',
  plan: 'free',
  family: { role: 'caregiver', ownerAccountId: 'a1', ownerName: 'Ana', plan: 'paid', readOnly: false },
  children: [{ ...mateo, role: 'caregiver', plan: 'paid', accountId: 'a1' }],
})

export const SYMPTOMS = [
  { code: 'cough', name: 'Tos', category: 'Respiratorio' },
  { code: 'fever', name: 'Fiebre', category: 'General' },
]

export function entry(over: Partial<IllnessEntry> = {}): IllnessEntry {
  return {
    id: 'e1',
    recordedAt: '2026-12-03T09:10:00Z',
    utcOffsetMinutes: -360,
    temperature: 38.5,
    measureSite: 'axillary',
    symptoms: [{ code: 'cough', name: 'Tos' }],
    note: 'vomitó una vez',
    consultation: null,
    createdByName: 'Ana',
    createdAt: '2026-12-03T09:11:00Z',
    correctedByName: null,
    correctedAt: null,
    version: 1,
    canEdit: true,
    ...over,
  }
}

export function list(entries: IllnessEntry[] = [entry()], over: Partial<IllnessList> = {}): IllnessList {
  return { entries, nextCursor: null, total: entries.length, ...over }
}

export function renderAt(path: string, element: ReactNode, routePath: string) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path={routePath} element={element} />
          <Route path="/children/:childId/bitacora" element={<div>BITACORA</div>} />
          <Route path="/children/:childId/bitacora/nueva" element={<div>NUEVA</div>} />
          <Route path="/children/:childId/bitacora/:entryId/editar" element={<div>EDITAR</div>} />
          <Route path="/yo/bitacora" element={<div>BITACORA</div>} />
          <Route path="/yo/bitacora/nueva" element={<div>NUEVA</div>} />
          <Route path="/yo/bitacora/:entryId/editar" element={<div>EDITAR</div>} />
          <Route path="/consultations/:id" element={<div>CONSULTA</div>} />
          <Route path="/children/:childId" element={<div>HIJO</div>} />
          <Route path="/home" element={<div>HOME</div>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}
