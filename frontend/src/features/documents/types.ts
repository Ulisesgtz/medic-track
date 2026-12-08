// The shapes of specs/103's API (contracts/api.md).

export type DocumentType = 'lab_test' | 'imaging' | 'insurance' | 'certificate' | 'medical_summary' | 'other'
export type FileKind = 'jpeg' | 'png' | 'webp' | 'pdf'
/** What the app says it uploads; the server decides by the signature. */
export type UploadIntent = 'photo' | 'pdf'

export interface DocumentSummary {
  id: string
  title: string
  type: DocumentType
  studyDate: string
  place: string | null
  fileCount: number
  linkCount: number
  version: number
}

export interface DocumentList {
  documents: DocumentSummary[]
  canWrite: boolean
  planAllowsAdd: boolean
}

export interface DocumentFile {
  id: string
  kind: FileKind
  name: string
  size: number
}

export interface DocumentLink {
  id: string
  /** Empty offline: the address is never kept on the phone (D10). */
  url: string
  host: string
  name: string | null
}

export interface DocumentDetail {
  id: string
  title: string
  type: DocumentType
  studyDate: string
  place: string | null
  note: string | null
  files: DocumentFile[]
  links: DocumentLink[]
  createdAt: string
  createdBy: string | null
  corrected: { at: string; by: string | null } | null
  version: number
  canWrite: boolean
  planAllowsAdd: boolean
}

export interface UploadedFile {
  uploadId: string
  kind: FileKind
  size: number
  name: string
}

/** A file of the final list of an edit: one already saved (`id`) or one just uploaded (`uploadId`). */
export type FileRefInput = { id: string } | { uploadId: string }
/** A link of the final list: an existing one (with `id`) or a new one. */
export interface LinkInput {
  id?: string
  url: string
  name: string | null
}

export interface CreateDocumentInput {
  title: string
  type: DocumentType
  studyDate: string
  place: string | null
  note: string | null
  uploads: string[]
  links: LinkInput[]
}

export interface UpdateDocumentInput extends Omit<CreateDocumentInput, 'uploads'> {
  expectedVersion: number
  files: FileRefInput[]
}
