import { useParams } from 'react-router-dom'
import { formatAgeLong } from '../../shared/age'
import { subjectAccessOf, subjectHref, type Subject } from '../../shared/subject'
import { useCurrentAccount } from '../auth/useCurrentAccount'
import { ILLNESS } from './illnessLogText'

/** Where the log of a subject is: `/children/:id/bitacora`, `/yo/bitacora` or `/personas/:accountId/bitacora`. */
export function illnessHref(subject: Subject, myAccountId: string | undefined): string {
  return `${subjectHref(subject, myAccountId)}/bitacora`
}

export interface IllnessScope {
  /** Whose log it is; undefined while the account is still loading (the person's own id comes from it). */
  subject: Subject | undefined
  /** The child's id when it is a child's log (the sidebar highlights it). */
  childId: string | undefined
  /** The session can write down, correct and delete here (any role in a child's; only the person themself in theirs). */
  canWrite: boolean
  /** The plan of what the log belongs to is the free one: the chart is not asked and shows the plan card. */
  free: boolean
  /** The log's own address, and what its pages say when leaving. */
  basePath: string
  backTo: string
  backLabel: string
  /** The person's first name (a child's or the person's own); undefined while it is not known. */
  name: string | undefined
  subtitle: string | undefined
  /** The child's birth date (YYYY-MM-DD): the earliest day that can be written down. */
  birthDate: string | undefined
  personal: boolean
  /** The account answered but knows nothing of this subject (a child not of the session, a person who stopped sharing). */
  missing: boolean
  loading: boolean
}

/**
 * Whose log the route names (specs/082): `/children/:childId/bitacora…` a child's, `/personas/:accountId/bitacora…` somebody's who
 * shares with the session (read-only), and `/yo/bitacora…` the session's own. The same pages serve the three.
 */
export function useIllnessScope(): IllnessScope {
  const { childId, accountId } = useParams<{ childId?: string; accountId?: string }>()
  const query = useCurrentAccount()
  const account = query.data
  const loading = query.isPending

  if (childId) {
    const child = account?.children.find((c) => c.id === childId)
    const subject: Subject = { kind: 'child', childId }
    return {
      subject,
      childId,
      canWrite: true,
      free: subjectAccessOf(account, subject).isFree,
      basePath: `/children/${childId}/bitacora`,
      backTo: `/children/${childId}`,
      backLabel: child ? ILLNESS.backChild(child.firstName) : ILLNESS.backHome,
      name: child?.firstName,
      subtitle: child ? `${child.firstName} · ${formatAgeLong(child.birthDate)}` : ILLNESS.subtitle,
      birthDate: child?.birthDate,
      personal: false,
      missing: query.isSuccess && child === undefined,
      loading,
    }
  }

  const shared = accountId !== undefined && accountId !== account?.id
  const id = accountId ?? account?.id
  const person = shared ? account?.sharedProfiles?.find((p) => p.accountId === accountId) : undefined
  const name = shared ? person?.firstName : account?.firstName
  const subject: Subject | undefined = id ? { kind: 'person', accountId: id } : undefined
  return {
    subject,
    childId: undefined,
    canWrite: !shared,
    free: subject ? subjectAccessOf(account, subject).isFree : false,
    basePath: shared ? `/personas/${accountId}/bitacora` : '/yo/bitacora',
    backTo: shared ? `/personas/${accountId}` : '/yo',
    backLabel: name ? ILLNESS.backChild(name) : ILLNESS.backHome,
    name,
    subtitle: name ?? ILLNESS.subtitle,
    birthDate: undefined,
    personal: !shared,
    missing: query.isSuccess && shared && person === undefined,
    loading,
  }
}
