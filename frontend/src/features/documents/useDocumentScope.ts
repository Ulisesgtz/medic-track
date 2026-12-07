import { useParams } from 'react-router-dom'
import { formatAgeLong } from '../../shared/age'
import type { Subject } from '../../shared/subject'
import { useCurrentAccount } from '../auth/useCurrentAccount'

export interface DocumentScope {
  /** Whose documents they are; undefined while the account is loading. */
  subject: Subject | undefined
  /** The child's id (the sidebar highlights it). */
  childId: string | undefined
  /** The documents' own address, and where its pages go back to. */
  basePath: string
  backTo: string
  backLabel: string
  name: string | undefined
  subtitle: string | undefined
  /** The child's birth date (YYYY-MM-DD): the earliest day a study can have. */
  birthDate: string | undefined
  /** The account answered but knows no such child. */
  missing: boolean
  loading: boolean
}

/**
 * Whose documents the route names: `/children/:childId/documentos…` (specs/103). The pages ask this once; the person's own
 * documents are a later phase and will add their routes here.
 */
export function useDocumentScope(): DocumentScope {
  const { childId } = useParams<{ childId: string }>()
  const query = useCurrentAccount()
  const child = query.data?.children.find((c) => c.id === childId)
  return {
    subject: childId ? { kind: 'child', childId } : undefined,
    childId,
    basePath: `/children/${childId}/documentos`,
    backTo: `/children/${childId}`,
    backLabel: child ? `← ${child.firstName}` : '← Inicio',
    name: child?.firstName,
    subtitle: child ? `${child.firstName} · ${formatAgeLong(child.birthDate)}` : undefined,
    birthDate: child?.birthDate,
    missing: query.isSuccess && child === undefined,
    loading: query.isPending,
  }
}
