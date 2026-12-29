import { createContext, useContext } from 'react'

/**
 * Where a window is drawn: `<body>`, except for the windows of something that covers the whole app (specs/111, the acceptance
 * request), which belong inside it: everything else in `<body>` is inert then.
 */
export const DialogHostContext = createContext<HTMLElement | null>(null)

export const useDialogHost = () => useContext(DialogHostContext) ?? document.body
