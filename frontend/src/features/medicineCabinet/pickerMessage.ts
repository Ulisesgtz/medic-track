import type { Target } from './boxReader/types'
import { CABINET } from './cabinetText'
import type { usePickerReading } from './usePickerReading'

// specs/113 contract, section 3: what the panel says at each moment. Pure.

export interface PickerMoment {
  web: boolean
  target: Target
  status: ReturnType<typeof usePickerReading>['status']
  detecting: boolean
  hasWords: boolean
  moving: boolean
}

export interface PickerMessage {
  ask?: string
  help?: string
  /** The bar: the app is looking for the text or reading. */
  busy?: boolean
}

const { picker } = CABINET
type Device = 'phone' | 'web'

function failed(target: Target): PickerMessage {
  if (target === 'expires') return { ask: picker.badDate, help: picker.badDateHelp }
  return { ask: picker.unreadable, help: picker.unreadableHelp }
}

function choosing({ target, hasWords, moving }: PickerMoment, device: Device): PickerMessage {
  const help = moving ? picker.moving : undefined
  if (!hasWords) return { ask: picker.noText, help: help ?? picker.noTextHelp[device] }
  return { ask: picker.ask[target][device], help: help ?? picker.help[device] }
}

export function pickerMessage(moment: PickerMoment): PickerMessage {
  const device: Device = moment.web ? 'web' : 'phone'
  if (moment.status === 'reviewing') return { help: picker.read }
  if (moment.status === 'reading') return { ask: picker.reading, busy: true }
  if (moment.status === 'unreadable') return failed(moment.target)
  if (moment.detecting) return { ask: picker.searching, help: moment.moving ? picker.moving : picker.help[device], busy: true }
  return choosing(moment, device)
}
