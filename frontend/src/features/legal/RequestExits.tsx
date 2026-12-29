import { Link } from 'react-router-dom'
import { downloadMyData } from '../account/api'
import { DownloadReadyActions, DownloadStatus } from '../account/DownloadCard'
import { ACCOUNT } from '../account/accountText'
import { useDownload } from '../account/useDownload'
import { useLogout } from '../auth/useLogout'
import { LEGAL } from './legalText'

const texts = LEGAL.request
const exit =
  'inline-flex min-h-11 cursor-pointer items-center text-[15px] font-extrabold text-action underline disabled:cursor-wait disabled:opacity-60'

const Dot = () => (
  <span aria-hidden="true" className="text-muted">
    ·
  </span>
)

/** «¿No quieres aceptar?» (specs/111, ui.md §4): take the data, delete the account or log out. */
export function RequestExits({ accountId, variant }: { accountId: string; variant: 'phone' | 'desktop' }) {
  const download = useDownload((token) => downloadMyData(accountId, token))
  const logout = useLogout()
  const working = download.state === 'working'
  return (
    <section aria-labelledby="request-decline" className="flex flex-col gap-2">
      <h2 id="request-decline" className="text-[17px] font-black text-ink">
        {texts.declineTitle}
      </h2>
      {/* No dots on the phone: the links wrap there and one would hang at the end of a line. */}
      <div className={`flex flex-wrap items-center ${variant === 'desktop' ? 'gap-x-3' : 'gap-x-5'}`}>
        <button type="button" disabled={working} onClick={() => void download.start()} className={exit}>
          {working ? ACCOUNT.downloading : texts.download}
        </button>
        {variant === 'desktop' && <Dot />}
        <Link to="/cuenta/eliminar" className={exit}>
          {texts.remove}
        </Link>
        {variant === 'desktop' && <Dot />}
        <button type="button" onClick={() => void logout()} className={exit}>
          {texts.logout}
        </button>
      </div>
      <div className="flex flex-wrap gap-3 empty:hidden">
        <DownloadReadyActions download={download} variant={variant} />
      </div>
      <DownloadStatus download={download} />
    </section>
  )
}
