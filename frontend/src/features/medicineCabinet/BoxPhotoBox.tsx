import type { RefObject } from 'react'
import { CABINET } from './cabinetText'

// specs/062 and specs/113: the form's photo box — none yet, a saved one, or a new one to read data from.

const outline = 'inline-flex min-h-11 cursor-pointer items-center justify-center rounded-[14px] border-2 border-action px-3 text-[15px] font-extrabold text-action hover:bg-hint'
const textButton = 'min-h-11 cursor-pointer self-start text-[15px] font-extrabold whitespace-nowrap text-action hover:underline'

export type PhotoKind = 'none' | 'new' | 'unopenable' | 'saved'

interface Props {
  desktop: boolean
  kind: PhotoKind
  src: string | null
  openRef: RefObject<HTMLButtonElement | null>
  onCamera: () => void
  onGallery: () => void
  onOpen: (from: HTMLElement) => void
  onRemove: () => void
}

function Empty({ desktop, onCamera, onGallery }: Props) {
  return (
    <div className="flex flex-col gap-2.5 rounded-[18px] border-[1.5px] border-dashed border-hint-border bg-surface p-4">
      <span className="text-[14px] leading-normal text-body">{desktop ? CABINET.photoHelpWeb : CABINET.photoHelpPhone}</span>
      {desktop ? (
        <button type="button" onClick={onGallery} className={`${outline} self-start px-5`}>
          {CABINET.choosePhoto}
        </button>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={onCamera} className={outline}>
            {CABINET.takePhoto}
          </button>
          <button type="button" onClick={onGallery} className={outline}>
            {CABINET.galleryPhoto}
          </button>
        </div>
      )}
    </div>
  )
}

const TEXT: Partial<Record<PhotoKind, { title: string; body: string }>> = {
  new: { title: CABINET.photoLabel, body: CABINET.photoKept },
  unopenable: { title: CABINET.unopenableTitle, body: CABINET.unopenableBody },
}

export function BoxPhotoBox(props: Props) {
  const { desktop, kind, src, openRef, onGallery, onOpen, onRemove } = props
  if (kind === 'none') return <Empty {...props} />
  const text = TEXT[kind]
  return (
    <div aria-live="polite" className="flex items-start gap-3.5 rounded-[18px] border-[1.5px] border-hint-border bg-surface p-3.5">
      <span className="h-24 w-[72px] flex-none overflow-hidden rounded-xl border border-hint-border bg-hint">{src && <img src={src} alt={CABINET.photoLabel} className="h-full w-full object-cover" />}</span>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        {text && (
          <>
            <span className="text-[16px] font-extrabold text-ink">{text.title}</span>
            <span className="text-[15px] leading-[1.4] text-body">{text.body}</span>
          </>
        )}
        <div className={desktop ? 'flex flex-col items-start' : 'flex flex-wrap gap-x-[18px]'}>
          {kind === 'new' && (
            <button ref={openRef} type="button" onClick={(e) => onOpen(e.currentTarget)} className={textButton}>
              {CABINET.openPhoto}
            </button>
          )}
          <button type="button" onClick={onGallery} className={textButton}>
            {CABINET.changePhoto}
          </button>
          {kind === 'saved' && (
            <button type="button" onClick={onRemove} className={textButton}>
              {CABINET.removePhoto}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
