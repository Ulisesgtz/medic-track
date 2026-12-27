import { createContext, useContext, useLayoutEffect } from 'react'

/** The section of a `RevealRegion` that the component is in. */
export const RevealSlotReport = createContext<(() => void) | null>(null)

/**
 * A section says its query answered: data, an error or «needs connection» (research R2). Before paint, so with stored data
 * the shape is never seen. Outside a region it does nothing, so the section behaves the same on other screens.
 */
export function useReportSettled(settled: boolean) {
  const report = useContext(RevealSlotReport)
  useLayoutEffect(() => {
    if (settled) report?.()
  }, [settled, report])
}
