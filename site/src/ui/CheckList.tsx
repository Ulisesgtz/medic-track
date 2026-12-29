/** Una lista con palomitas en tinta. */
export function CheckList({ items, className }: { items: readonly string[]; className: string }) {
  return (
    <ul className={className}>
      {items.map((item) => (
        <li key={item} className="flex gap-3">
          <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" className="mt-0.5 flex-none">
            <path d="M5 12.5l4.5 4.5L19 7.5" className="fill-none stroke-ink [stroke-linecap:round] [stroke-linejoin:round]" strokeWidth="3" />
          </svg>
          <span>{item}</span>
        </li>
      ))}
    </ul>
  )
}
