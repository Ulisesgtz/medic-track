// specs/110 (research R5): the sidebar's place while the account loads, on the web from 1024px: the same dark band with fixed
// shapes, so the screen does not move 280px when `ChildrenSidebar` arrives. Decoration only; the screen says that it loads.

export function SidebarPlaceholder() {
  return (
    <aside aria-hidden="true" className="sticky top-0 flex h-screen w-[280px] shrink-0 flex-col gap-8 overflow-hidden bg-band px-6 py-7">
      <span className="flex items-center gap-2.5">
        <span className="h-[34px] w-[34px] rounded-[10px] bg-ink-soft" />
        <span className="h-4 w-[110px] rounded-md bg-ink-soft" />
      </span>
      <span className="flex flex-col gap-2.5">
        <span className="h-11 rounded-2xl bg-ink-soft" />
        <span className="h-11 rounded-2xl bg-ink-soft" />
      </span>
    </aside>
  )
}
