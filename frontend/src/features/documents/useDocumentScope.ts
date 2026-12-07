import { useParams } from 'react-router-dom'
import { formatAgeLong } from '../../shared/age'
import type { Subject } from '../../shared/subject'
import { useCurrentAccount } from '../auth/useCurrentAccount'

export interface DocumentScope {
  /** Whose documents they are; undefined while the account is loading (the person's own id comes from it). */
  subject: Subject | undefined
  /** The child's id (the sidebar highlights it). */
  childId: string | undefined
  /** The session may write here (a child's: the server decides by role; the person's own: yes; somebody else's: never). */
  canWrite: boolean
  /** The documents' own address, and where its pages go back to. */
  basePath: string
  backTo: string
  backLabel: string
  name: string | undefined
  subtitle: string | undefined
  /** The child's birth date (YYYY-MM-DD): the earliest day a study can have. */
  birthDate: string | undefined
  /** They are the session's own documents. */
  personal: boolean
  /** The account answered but knows no such child or shared person. */
  missing: boolean
  loading: boolean
}

type Account = ReturnType<typeof useCurrentAccount>['data']
interface Load {
  isSuccess: boolean
  isPending: boolean
}

function childScope(childId: string, account: Account, load: Load): DocumentScope {
  const child = account?.children.find((c) => c.id === childId)
  return {
    subject: { kind: 'child', childId },
    childId,
    canWrite: true,
    basePath: `/children/${childId}/documentos`,
    backTo: `/children/${childId}`,
    backLabel: child ? `← ${child.firstName}` : '← Inicio',
    name: child?.firstName,
    subtitle: child ? `${child.firstName} · ${formatAgeLong(child.birthDate)}` : undefined,
    birthDate: child?.birthDate,
    personal: false,
    missing: load.isSuccess && child === undefined,
    loading: load.isPending,
  }
}

function personScope(accountId: string | undefined, account: Account, load: Load): DocumentScope {
  const shared = accountId !== undefined && accountId !== account?.id
  const person = shared ? account?.sharedProfiles?.find((p) => p.accountId === accountId) : undefined
  const name = shared ? person?.firstName : account?.firstName
  const id = accountId ?? account?.id
  return {
    subject: id ? { kind: 'person', accountId: id } : undefined,
    childId: undefined,
    canWrite: !shared,
    basePath: shared ? `/personas/${accountId}/documentos` : '/yo/documentos',
    backTo: shared ? `/personas/${accountId}` : '/yo',
    backLabel: name ? `← ${name}` : '← Inicio',
    name,
    subtitle: name,
    birthDate: undefined,
    personal: !shared,
    missing: load.isSuccess && shared && person === undefined,
    loading: load.isPending,
  }
}

/**
 * Whose documents the route names (specs/103): `/children/:childId/documentos…` a child's, `/yo/documentos…` the session's own and
 * `/personas/:accountId/documentos…` somebody's who shares with it (read only). The pages ask this once.
 */
export function useDocumentScope(): DocumentScope {
  const { childId, accountId } = useParams<{ childId?: string; accountId?: string }>()
  const query = useCurrentAccount()
  const load = { isSuccess: query.isSuccess, isPending: query.isPending }
  return childId ? childScope(childId, query.data, load) : personScope(accountId, query.data, load)
}
