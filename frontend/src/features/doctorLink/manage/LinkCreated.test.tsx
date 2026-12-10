import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { DL } from '../doctorLinkText'
import { doctorLinkUrl } from '../api'
import { LinkCreated } from './LinkCreated'

afterEach(() => {
  vi.restoreAllMocks()
  Object.defineProperty(navigator, 'share', { value: undefined, configurable: true })
})

describe('LinkCreated', () => {
  it('builds the address with the token in the fragment', () => {
    expect(doctorLinkUrl('https://x.test', 'T')).toBe('https://x.test/medico#T')
  })

  it('says so, with the link still there, when the browser cannot copy; no share button without navigator.share', async () => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: vi.fn().mockRejectedValue(new Error('no')) }, configurable: true })
    Object.defineProperty(navigator, 'share', { value: undefined, configurable: true })
    render(<LinkCreated token="T" onDone={() => undefined} />)
    await userEvent.click(screen.getByRole('button', { name: DL.created.copy }))
    expect(await screen.findByRole('alert')).toHaveTextContent(DL.created.copyFailed)
    expect((screen.getByLabelText(DL.created.linkLabel) as HTMLInputElement).value).toMatch(/\/medico#T$/)
    expect(screen.queryByRole('button', { name: DL.created.share })).not.toBeInTheDocument()
  })

  it('shares the link where the browser can, and tells the page when done', async () => {
    const share = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'share', { value: share, configurable: true })
    const onDone = vi.fn()
    render(<LinkCreated token="T" onDone={onDone} />)
    await userEvent.click(screen.getByRole('button', { name: DL.created.share }))
    expect(share).toHaveBeenCalledWith({ url: `${window.location.origin}/medico#T` })
    await userEvent.click(screen.getByRole('button', { name: DL.created.done }))
    expect(onDone).toHaveBeenCalled()
  })
})
