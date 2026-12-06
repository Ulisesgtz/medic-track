import type { Account } from '../home/types'

export interface DoctorsAccess {
  /** The family's owner account: the directory is theirs (specs/099 research R1). */
  ownerId: string | undefined
  canView: boolean
  /** Add, edit and remove: the owner (any plan) or a Tutor of a paid family. */
  canEdit: boolean
}

/**
 * What the session can do with the family's directory of doctors. Only avoids offering what the server would refuse (it decides with
 * the family rule `access.OnAccount`, and no plan is asked). A Child-role member sees nothing; a Caregiver and a Tutor of a family
 * that stopped paying only see and call.
 */
export function doctorsAccess(account: Account | undefined): DoctorsAccess {
  if (!account) return { ownerId: undefined, canView: false, canEdit: false }
  const family = account.family
  if (!family) return { ownerId: account.id, canView: true, canEdit: true }
  if (family.role === 'child') return { ownerId: family.ownerAccountId, canView: false, canEdit: false }
  return { ownerId: family.ownerAccountId, canView: true, canEdit: family.role === 'tutor' && family.plan === 'paid' && !family.readOnly }
}

/** Whether the session sees the directory (a Child-role member never does): the home counts the row of «Lo demás» with this. */
export const showsDoctors = (account: Account) => doctorsAccess(account).canView
