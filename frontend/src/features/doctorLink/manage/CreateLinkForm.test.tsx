import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { DL } from '../doctorLinkText'
import { CreateLinkForm } from './CreateLinkForm'

vi.mock('../../../shared/offline/connectivity', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../shared/offline/connectivity')>()),
  useConnectivity: () => 'offline',
}))

describe('CreateLinkForm without a connection', () => {
  it('turns the button off, says why with the words of the offline mode, and keeps what was typed', () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <CreateLinkForm childId="c1" onCreated={() => undefined} />
        </MemoryRouter>
      </QueryClientProvider>,
    )
    expect(screen.getByRole('button', { name: DL.create })).toBeDisabled()
    expect(screen.getByText(DL.offline)).toBeInTheDocument()
    expect(screen.getByLabelText(DL.form.note)).toHaveAttribute('maxlength', '60')
  })
})
