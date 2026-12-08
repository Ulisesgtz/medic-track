import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { FileAttachments } from './FileAttachments'
import { useFileUploads } from './useFileUploads'
import { pdfProblem, uploadMessage } from './uploadProblems'
import { DocumentApiError } from './api'
import { DOCS } from './documentText'
import type { AttachedFile } from './documentForm'
import { callsOf, stubApi } from '../medicineCabinet/cabinet.test-utils'

const uploadFile = vi.fn()
vi.mock('./upload', () => ({ uploadFile: (...args: unknown[]) => uploadFile(...args) }))
vi.mock('../consultations/shrinkPhoto', () => ({ shrinkPhoto: async (f: File) => f }))

const done = { uploadId: 'u1', kind: 'jpeg', size: 1500, name: 'estudio.jpg' }

function Harness({
  initial = [] as AttachedFile[],
  error,
}: {
  initial?: AttachedFile[]
  error?: string
}) {
  const [files, setFiles] = useState<AttachedFile[]>(initial)
  const uploads = useFileUploads('child-1', (update) => setFiles(update))
  return (
    <QueryClientProvider client={new QueryClient()}>
      <FileAttachments
        subject="child-1"
        files={files}
        onChange={setFiles}
        error={error}
        errorId="err"
        uploads={uploads}
      />
    </QueryClientProvider>
  )
}

const pending = (progress: number) => {
  let release: (v: unknown) => void = () => {}
  const promise = new Promise((resolve) => (release = resolve))
  uploadFile.mockImplementationOnce((_s, _b, _n, _i, _t, onProgress: (f: number) => void) => {
    onProgress(progress)
    return { promise, abort: vi.fn() }
  })
  return release
}

describe('FileAttachments', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    uploadFile.mockReset()
  })

  it('the photo input offers the library and has no capture', () => {
    render(<Harness />)
    const input = screen.getByTestId('photo-input')
    expect(input).toHaveAttribute('accept', 'image/*')
    expect(input).not.toHaveAttribute('capture')
    expect(screen.getByText('0 de 10')).toBeInTheDocument()
  })

  it('shows the progress and then the file with its kind and size', async () => {
    const release = pending(0.64)
    render(<Harness />)
    fireEvent.change(screen.getByTestId('photo-input'), {
      target: { files: [new File(['x'], 'estudio.jpg', { type: 'image/jpeg' })] },
    })
    expect(await screen.findByText('Subiendo · 64 %')).toBeInTheDocument()
    release(done)
    expect(await screen.findByText('Foto · 1 KB')).toBeInTheDocument()
    expect(screen.getByText('1 de 10')).toBeInTheDocument()
    expect(screen.queryByText(/Subiendo/)).toBeNull()
    expect(uploadFile.mock.calls[0][3]).toBe('photo')
  })

  it('sends a PDF as a pdf and keeps two uploads that end together', async () => {
    uploadFile.mockReturnValueOnce({
      promise: Promise.resolve({ ...done, uploadId: 'u1' }),
      abort: vi.fn(),
    })
    uploadFile.mockReturnValueOnce({
      promise: Promise.resolve({ uploadId: 'u2', kind: 'pdf', size: 700000, name: 'a.pdf' }),
      abort: vi.fn(),
    })
    render(<Harness />)
    fireEvent.change(screen.getByTestId('pdf-input'), {
      target: { files: [new File(['x'], 'a.pdf', { type: 'application/pdf' })] },
    })
    fireEvent.change(screen.getByTestId('photo-input'), {
      target: { files: [new File(['x'], 'estudio.jpg', { type: 'image/jpeg' })] },
    })
    expect(await screen.findByText('PDF · 684 KB')).toBeInTheDocument()
    expect(await screen.findByText('Foto · 1 KB')).toBeInTheDocument()
    expect(uploadFile.mock.calls.map((c) => c[3]).sort()).toEqual(['pdf', 'photo'])
  })

  it('refuses a PDF over 10 MB or not a PDF before sending anything', async () => {
    render(<Harness />)
    const big = new File(['x'], 'big.pdf', { type: 'application/pdf' })
    Object.defineProperty(big, 'size', { value: 11 * 1024 * 1024 })
    fireEvent.change(screen.getByTestId('pdf-input'), { target: { files: [big] } })
    expect(await screen.findByRole('alert')).toHaveTextContent(DOCS.fileTooLarge)
    fireEvent.change(screen.getByTestId('pdf-input'), {
      target: { files: [new File(['x'], 'a.txt', { type: 'text/plain' })] },
    })
    expect(await screen.findByRole('alert')).toHaveTextContent(DOCS.fileNotAllowed)
    expect(uploadFile).not.toHaveBeenCalled()
  })

  it('says why the server refused a file and changes nothing', async () => {
    uploadFile.mockReturnValueOnce({
      promise: Promise.reject(
        new DocumentApiError('validation', 'x', [{ field: 'file', message: 'not_allowed' }]),
      ),
      abort: vi.fn(),
    })
    render(<Harness />)
    fireEvent.change(screen.getByTestId('photo-input'), {
      target: { files: [new File(['x'], 'a.jpg', { type: 'image/jpeg' })] },
    })
    expect(await screen.findByText(DOCS.fileNotAllowed)).toBeInTheDocument()
    expect(screen.getByText('0 de 10')).toBeInTheDocument()
  })

  it('takes a file back from the waiting zone with Quitar', async () => {
    const mock = stubApi({ 'DELETE /children/child-1/document-uploads/u1': { status: 204 } })
    render(
      <Harness initial={[{ uploadId: 'u1', kind: 'jpeg', name: 'estudio.jpg', size: 2048 }]} />,
    )
    await userEvent.click(screen.getByRole('button', { name: 'Quitar estudio.jpg' }))
    await waitFor(() => expect(screen.queryByText('estudio.jpg')).toBeNull())
    expect(callsOf(mock)).toEqual(['DELETE /children/child-1/document-uploads/u1'])
  })

  it('keeps the file and says so when Quitar fails', async () => {
    stubApi({
      'DELETE /children/child-1/document-uploads/u1': {
        status: 503,
        body: { error: 'photo_storage_unavailable' },
      },
    })
    render(
      <Harness initial={[{ uploadId: 'u1', kind: 'jpeg', name: 'estudio.jpg', size: 2048 }]} />,
    )
    await userEvent.click(screen.getByRole('button', { name: 'Quitar estudio.jpg' }))
    expect(await screen.findByText(DOCS.saveFailed)).toBeInTheDocument()
    expect(screen.getByText('estudio.jpg')).toBeInTheDocument()
  })

  it('turns the buttons off at ten files and shows the group error', () => {
    const ten = Array.from({ length: 10 }, (_, i) => ({
      uploadId: `u${i}`,
      kind: 'jpeg' as const,
      name: `f${i}.jpg`,
      size: 10,
    }))
    render(<Harness initial={ten} error={DOCS.noAttachments} />)
    expect(screen.getByRole('button', { name: 'Agregar foto' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Agregar PDF' })).toBeDisabled()
    expect(screen.getByText(DOCS.noAttachments)).toHaveAttribute('id', 'err')
  })

  it('words the failures', () => {
    expect(
      uploadMessage(
        new DocumentApiError('validation', 'x', [{ field: 'file', message: 'too_large' }]),
      ),
    ).toBe(DOCS.fileTooLarge)
    expect(uploadMessage(new DocumentApiError('storage', 'x'))).toBe(DOCS.saveFailed)
    expect(uploadMessage(new Error('x'))).toBe(DOCS.saveFailed)
    expect(pdfProblem(new File(['x'], 'ok.PDF', { type: '' }))).toBeNull()
  })
})
