import { medBg, shortDay, type NumberedMedication } from './treatmentDays'

/**
 * Spec 104 (R5): the phone's key of the calendar, under its card: each medication with its numbered circle and name, in two
 * columns, and «finalizado el 20 oct» under one that was ended. The web has this list in the calendar heading instead.
 */
export function PhoneMedLegend({ meds }: { meds: NumberedMedication[] }) {
  return (
    <div className="rounded-[22px] bg-surface px-4 py-3.5 shadow-[0_8px_20px_rgba(4,37,43,0.07)]">
      <ul aria-label="Medicamentos del calendario" className="grid grid-cols-2 gap-x-3 gap-y-1.5">
        {meds.map(({ number, medication, range }) => (
          <li key={medication.id} className="min-w-0">
            <span className="flex min-h-7 min-w-0 items-center gap-2 text-[14px] font-extrabold text-calendar-name">
              <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[13px] font-black text-on-med ${medBg(number)}`}>
                {number}
                <span className="sr-only"> </span>
              </span>
              <span className="min-w-0 truncate">{medication.name}</span>
            </span>
            {medication.endedAt && range && <div className="mt-[-2px] ml-8 text-[12px] font-bold text-calendar-note">finalizado el {shortDay(range.end)}</div>}
          </li>
        ))}
      </ul>
    </div>
  )
}
