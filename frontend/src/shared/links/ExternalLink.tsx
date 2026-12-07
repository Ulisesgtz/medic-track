import type { ReactNode } from 'react'
import { parseLink } from './safeLink'

interface ExternalLinkProps {
  href: string
  className?: string
  children: ReactNode
}

/**
 * The only way the app turns a stored link into a tap (specs/103, D6): a new tab that gets neither the window (`noopener`) nor
 * the origin (`noreferrer`, `no-referrer`). A link that does not pass `parseLink` is drawn as plain text, with no `<a>`, so a
 * `javascript:` or `data:` address that got into the data can never be run.
 */
export function ExternalLink({ href, className, children }: ExternalLinkProps) {
  if (!parseLink(href).ok || href !== href.trim()) return <span className={className}>{children}</span>
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer" className={className}>
      {children}
    </a>
  )
}
