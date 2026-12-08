import { render } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { account } from '../medicineCabinet/cabinet.test-utils'
import type { DocumentDetail, DocumentList, DocumentSummary } from './types'

export { account, stubApi, stubWeb, bodyOf, callsOf } from '../medicineCabinet/cabinet.test-utils'

// Fixtures for the documents' tests (specs/103).

export const mateo = { id: 'child-1', firstName: 'Mateo', lastName: 'Morales', birthDate: '2021-03-14', height: null, weight: null }
export const owner = account({ children: [mateo] })
export const freeOwner = account({ plan: 'free', children: [mateo] })
export const caregiver = account({
  id: 'r1',
  firstName: 'Rosa',
  plan: 'free',
  family: { role: 'caregiver', ownerAccountId: 'a1', ownerName: 'Ana', plan: 'paid', readOnly: false },
  children: [{ ...mateo, role: 'caregiver', plan: 'paid', accountId: 'a1' }],
})

export function summary(over: Partial<DocumentSummary> = {}): DocumentSummary {
  return { id: 'd1', title: 'Hemograma completo', type: 'lab_test', studyDate: '2026-10-03', place: 'Laboratorio Chopo', fileCount: 1, linkCount: 1, version: 1, ...over }
}

export function list(documents: DocumentSummary[] = [summary()], over: Partial<DocumentList> = {}): DocumentList {
  return { documents, canWrite: true, planAllowsAdd: true, ...over }
}

export function detail(over: Partial<DocumentDetail> = {}): DocumentDetail {
  return {
    id: 'd1',
    title: 'Hemograma completo',
    type: 'lab_test',
    studyDate: '2026-10-03',
    place: 'Laboratorio Chopo',
    note: 'En ayunas',
    files: [{ id: 'f1', kind: 'pdf', name: 'resultado.pdf', size: 612 * 1024 }],
    links: [{ id: 'l1', url: 'https://lab.example.com/r', host: 'lab.example.com', name: 'Resultados en línea' }],
    createdAt: '2026-10-04T12:00:00Z',
    createdBy: 'Ana',
    corrected: null,
    version: 1,
    canWrite: true,
    planAllowsAdd: true,
    ...over,
  }
}

export function renderAt(
  path: string,
  element: ReactNode,
  routePath: string,
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } }),
) {
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path={routePath} element={element} />
          <Route path="/children/:childId" element={<div>HIJO</div>} />
          <Route path="/children/:childId/documentos" element={<div>LISTA</div>} />
          <Route path="/children/:childId/documentos/nuevo" element={<div>NUEVO</div>} />
          <Route path="/children/:childId/documentos/:documentId" element={<div>DETALLE</div>} />
          <Route path="/planes" element={<div>PLANES</div>} />
          <Route path="/home" element={<div>HOME</div>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}
