import { lazy, Suspense, type ComponentProps } from 'react'

// Loaded on demand, with the Markdown reader (specs/111, research R8).
const LegalDocumentDialog = lazy(() => import('./LegalDocumentDialog').then((m) => ({ default: m.LegalDocumentDialog })))

/** Its own boundary: the screen behind stays while the window loads. */
export function LazyLegalDocumentDialog(props: ComponentProps<typeof LegalDocumentDialog>) {
  return (
    <Suspense fallback={null}>
      <LegalDocumentDialog {...props} />
    </Suspense>
  )
}
