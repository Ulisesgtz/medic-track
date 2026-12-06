import { describe, expect, it } from 'vitest'
import { doctorsAccess } from './doctorsAccess'
import type { Account } from '../home/types'

const own = { id: 'a1', plan: 'free' } as Account
const member = (role: string, plan = 'paid') => ({ id: 'a2', plan: 'free', family: { role, ownerAccountId: 'owner', ownerName: 'Ana', plan, readOnly: false } }) as unknown as Account

describe('doctorsAccess', () => {
  it('knows nothing before the account loads', () => {
    expect(doctorsAccess(undefined)).toEqual({ ownerId: undefined, canView: false, canEdit: false })
  })

  it('the owner can do everything on any plan, on her own directory', () => {
    expect(doctorsAccess(own)).toEqual({ ownerId: 'a1', canView: true, canEdit: true })
  })

  it('a Tutor of a paid family edits the owner’s directory; of a lapsed one only sees', () => {
    expect(doctorsAccess(member('tutor'))).toEqual({ ownerId: 'owner', canView: true, canEdit: true })
    expect(doctorsAccess(member('tutor', 'free'))).toEqual({ ownerId: 'owner', canView: true, canEdit: false })
  })

  it('a Tutor of a family that is read only (its owner asked to delete the account) only sees', () => {
    const readOnly = member('tutor') as unknown as { family: { readOnly: boolean } }
    readOnly.family.readOnly = true
    expect(doctorsAccess(readOnly as unknown as Account)).toEqual({ ownerId: 'owner', canView: true, canEdit: false })
  })

  it('a Caregiver only sees and calls; a Child-role member sees nothing', () => {
    expect(doctorsAccess(member('caregiver'))).toEqual({ ownerId: 'owner', canView: true, canEdit: false })
    expect(doctorsAccess(member('child'))).toEqual({ ownerId: 'owner', canView: false, canEdit: false })
  })
})
