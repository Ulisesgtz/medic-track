import { useState } from 'react'
import { LONG_MONTHS } from '../../shared/date'
import { CalendarDayLabels } from './CalendarDayLabels'
import {
  dayName,
  labelsOn,
  marksOn,
  medBg,
  medBorder,
  monthGrid,
  pillHeight,
  rowLabelCount,
  monthOfDay,
  monthsOf,
  shiftDay,
  shortDay,
  slotsOn,
  treatmentSpan,
  weekDays,
  weekStart,
  type DayMark,
  type GridDay,
  type Month,
  type Range,
  type NumberedMedication,
} from './treatmentDays'

/** The dot of one medication in a day: its color ring, filled when all the doses of that day were given (specs/022). */
function Dot({ mark, selected }: { mark: DayMark; selected: boolean }) {
  const color = selected
    ? mark.taken
      ? 'border-bright bg-bright'
      : 'border-hint-border bg-transparent'
    : `${medBorder(mark.number)} ${mark.taken ? medBg(mark.number) : 'bg-transparent'}`
  return <span className={`box-border h-[9px] w-[9px] rounded-full border-2 ${color}`} />
}

/** The classes of a day's box and number by state: chosen (dark), inside the treatment (pale pill) or outside (plain). */
function dayLook(selected: boolean, inTreatment: boolean): { box: string; number: string } {
  if (selected) return { box: 'bg-band ring-2 ring-bright', number: 'font-black text-white' }
  if (inTreatment) {
    return { box: 'border border-hint-edge bg-hint transition-colors duration-200 hover:bg-hint-edge', number: 'font-extrabold text-ink' }
  }
  return { box: '', number: 'font-extrabold text-calendar-muted' }
}

interface DayPillProps {
  day: GridDay
  meds: NumberedMedication[]
  selected: boolean
  isToday: boolean
  desktop: boolean
  height: number
  onSelect: (day: string) => void
}

/**
 * One day: a pale pill when it is inside the treatment (with a dot per medication that has doses and, in spec 104, the
 * «Inicio» / «Fin» / «Un día» labels), the plain number when it is not. Its height is its row's (spec 104): the row decides.
 */
function DayPill({ day, meds, selected, isToday, desktop, height, onSelect }: DayPillProps) {
  const slots = slotsOn(day.key, meds)
  const inTreatment = marksOn(day.key, meds).length > 0
  const labels = labelsOn(day.key, meds)
  // Today keeps a thin ink ring while another day is chosen: seen without relying on color (specs/027).
  const todayRing = isToday && !selected ? 'ring-[1.5px] ring-inset ring-ink' : ''
  const look = dayLook(selected, inTreatment)
  // The labels are a sibling of the button, not inside it: axe compares the visible text of a button with its name, and the
  // name («19 de octubre, inicio de …») would not hold the words of the labels. They are drawn over it and let taps through.
  return (
    <div className="relative" style={{ height }}>
      <button
        type="button"
        aria-label={dayName(day.key, meds, { isToday, selected })}
        aria-pressed={selected}
        aria-current={isToday ? 'date' : undefined}
        onClick={() => onSelect(day.key)}
        className={`box-border flex h-full w-full cursor-pointer flex-col items-center gap-[5px] rounded-xl pt-[7px] focus:outline-none focus-visible:ring-2 focus-visible:ring-action ${todayRing} ${look.box}`}
      >
        <span className={`${desktop ? 'text-[16px]' : 'text-[15px]'} leading-[18px] ${look.number}`}>{day.day}</span>
        {inTreatment && (
          <span
            aria-hidden="true"
            className="grid justify-center gap-[3px]"
            style={{ gridTemplateColumns: `repeat(${Math.min(3, slots.length)}, max-content)` }}
          >
            {slots.map((slot, i) => (slot ? <Dot key={i} mark={slot} selected={selected} /> : <span key={i} className="h-[9px] w-[9px]" />))}
          </span>
        )}
      </button>
      {labels.length > 0 && <CalendarDayLabels labels={labels} desktop={desktop} selected={selected} />}
    </div>
  )
}

/** The medications of the calendar: a numbered circle and the name. In the web card's heading, on the right. */
function Legend({ meds }: { meds: NumberedMedication[] }) {
  return (
    <ul aria-label="Medicamentos del calendario" className="flex max-w-[430px] flex-wrap justify-end gap-x-4 gap-y-1.5">
      {meds.map(({ number, medication }) => (
        <li key={medication.id} className="flex min-h-7 min-w-0 items-center gap-2 text-[14px] font-extrabold text-calendar-name">
          <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[13px] font-black text-on-med ${medBg(number)}`}>
            {number}
            <span className="sr-only"> </span>
          </span>
          <span className="min-w-0 truncate">{medication.name}</span>
        </li>
      ))}
    </ul>
  )
}

interface TreatmentCalendarProps {
  meds: NumberedMedication[]
  /** The chosen day, `YYYY-MM-DD` (the page's: the medication cards show the doses of this same day, specs/023). */
  selected: string | null
  onSelect: (day: string) => void
  /** The parent's local today, `YYYY-MM-DD`. */
  today: string
  variant: 'phone' | 'desktop'
  /** Spacing around the block: here, so a consultation with nothing to show leaves no empty gap behind. */
  className?: string
}

interface Nav {
  label: string
  disabled: boolean
  go: () => void
}

/** What a page of the calendar shows: its title, its rows of days and the arrows that go to the neighbouring pages. */
interface Page {
  title: string
  rows: GridDay[][]
  prev: Nav
  next: Nav
  /** A single month needs no arrows on the web (the design draws none). */
  singleMonth: boolean
}

/** The phone's page: one week, Monday to Sunday. The arrows never go past the treatment. */
function weekPage(span: Range, monday: string, setWeek: (monday: string) => void): Page {
  const sunday = shiftDay(monday, 6)
  return {
    title: `${shortDay(monday)} – ${shortDay(sunday)}`,
    rows: [weekDays(monday)],
    prev: { label: 'Semana anterior', disabled: monday <= span.start, go: () => setWeek(shiftDay(monday, -7)) },
    next: { label: 'Semana siguiente', disabled: sunday >= span.end, go: () => setWeek(shiftDay(monday, 7)) },
    singleMonth: false,
  }
}

/** «Octubre»: the design writes the month title with a capital. */
const monthName = (month: number) => LONG_MONTHS[month][0].toUpperCase() + LONG_MONTHS[month].slice(1)

/** A month of the treatment, with its weeks as rows. */
function monthPage(months: Month[], view: Month, setView: (month: Month) => void): Page {
  const found = months.findIndex((m) => m.year === view.year && m.month === view.month)
  const index = found === -1 ? 0 : found
  const current = months[index]
  return {
    title: `${monthName(current.month)} ${current.year}`,
    rows: monthGrid(current),
    prev: { label: 'Mes anterior', disabled: index === 0, go: () => setView(months[index - 1]) },
    next: { label: 'Mes siguiente', disabled: index === months.length - 1, go: () => setView(months[index + 1]) },
    singleMonth: months.length === 1,
  }
}

/**
 * The page on screen. The month and the week are the calendar's own: paging never changes the chosen day, and until the
 * parent pages they follow it. Null when there is nothing to show.
 */
function useCalendarPage(meds: NumberedMedication[], selected: string | null, desktop: boolean) {
  const [mode, setMode] = useState<'week' | 'month'>(desktop ? 'month' : 'week')
  const [paged, setView] = useState<Month | null>(null)
  const [pagedWeek, setWeek] = useState<string | null>(null)
  const toggle = () => {
    setMode(mode === 'week' ? 'month' : 'week')
    setView(null)
    setWeek(null)
  }
  const page = pageOf({ meds, selected, week: !desktop && mode === 'week', paged, pagedWeek, setView, setWeek })
  return { page, mode, toggle }
}

interface PageInput {
  meds: NumberedMedication[]
  selected: string | null
  week: boolean
  paged: Month | null
  pagedWeek: string | null
  setView: (month: Month | null) => void
  setWeek: (monday: string | null) => void
}

function pageOf({ meds, selected, week, paged, pagedWeek, setView, setWeek }: PageInput): Page | null {
  const span = treatmentSpan(meds)
  const view = paged ?? (selected ? monthOfDay(selected) : null)
  if (!span || !selected || !view) return null
  return week ? weekPage(span, pagedWeek ?? weekStart(selected), setWeek) : monthPage(monthsOf(span), view, setView)
}

/** The arrow is drawn at the design's size (44 px on the phone, 36 px on the web) inside a 44 px touch area. */
function ArrowButton({ nav, glyph, desktop }: { nav: Nav; glyph: string; desktop: boolean }) {
  const size = desktop ? 'h-9 w-9 text-[20px]' : 'h-11 w-11 text-[22px]'
  return (
    <button
      type="button"
      aria-label={nav.label}
      disabled={nav.disabled}
      onClick={nav.go}
      className="group flex min-h-11 min-w-11 shrink-0 cursor-pointer items-center justify-center focus:outline-none disabled:cursor-default"
    >
      <span
        className={`flex items-center justify-center rounded-xl border border-hint-edge bg-hint font-extrabold text-action transition-colors duration-200 group-hover:bg-hint-edge group-focus-visible:ring-2 group-focus-visible:ring-action group-disabled:opacity-40 group-disabled:group-hover:bg-hint ${size}`}
      >
        {glyph}
      </span>
    </button>
  )
}

/** The web's heading (spec 104): both arrows together on the left, the title, and the legend on the right. */
function WebHeader({ page, meds }: { page: Page; meds: NumberedMedication[] }) {
  return (
    <div className="flex items-center gap-0.5">
      {!page.singleMonth && (
        <span className="-ml-1 flex gap-0.5">
          <ArrowButton nav={page.prev} glyph="‹" desktop />
          <ArrowButton nav={page.next} glyph="›" desktop />
        </span>
      )}
      <p aria-live="polite" className={`text-[22px] font-black whitespace-nowrap text-ink ${page.singleMonth ? 'pl-1' : 'pl-2'}`}>
        {page.title}
      </p>
      <span className="flex-1" />
      <Legend meds={meds} />
    </div>
  )
}

function PhoneHeader({ page }: { page: Page }) {
  return (
    <div className="flex items-center gap-1.5">
      <ArrowButton nav={page.prev} glyph="‹" desktop={false} />
      <p aria-live="polite" className="flex-1 text-center text-[17px] font-black text-ink">
        {page.title}
      </p>
      <ArrowButton nav={page.next} glyph="›" desktop={false} />
    </div>
  )
}

const WEEKDAY_LETTERS = ['L', 'M', 'M', 'J', 'V', 'S', 'D']

interface DayGridProps {
  rows: GridDay[][]
  meds: NumberedMedication[]
  selected: string
  today: string
  desktop: boolean
  onSelect: (day: string) => void
}

/** The letters and the days. Every pill of a row has the height its busiest day needs, so the row stays aligned (spec 104). */
function DayGrid({ rows, meds, selected, today, desktop, onSelect }: DayGridProps) {
  return (
    <div className={`grid grid-cols-7 ${desktop ? 'gap-1.5' : 'gap-1'}`}>
      {WEEKDAY_LETTERS.map((d, i) => (
        <div key={i} aria-hidden="true" className="text-center text-[12px] font-extrabold text-calendar-muted">
          {d}
        </div>
      ))}
      {rows.map((row) => {
        const height = pillHeight(rowLabelCount(row.filter((d) => d.inMonth).map((d) => d.key), meds), desktop, meds.length)
        return row.map((day) =>
          day.inMonth ? (
            <DayPill
              key={day.key}
              day={day}
              meds={meds}
              selected={day.key === selected}
              isToday={day.key === today}
              desktop={desktop}
              height={height}
              onSelect={onSelect}
            />
          ) : (
            <div key={day.key} style={{ height }} />
          ),
        )
      })}
    </div>
  )
}

/**
 * One calendar for the whole consultation, in the look of the design of specs/022: every day of the treatment is a pale
 * pill with one dot per medication that has doses that day — filled when they were all given, empty if not — the chosen
 * day is dark with a cyan ring and today has a thin ink ring. The chosen day belongs to the page (specs/023): tapping a day
 * calls `onSelect`, and the medication cards show that day's doses. Each dot keeps its own place whether or not the other
 * medications have doses, so its position says which medication it is: colors are never the only way to know. It only
 * presents what the detail already has. specs/056 (research R6): the phone shows one week and opens to the month with «Ver
 * mes»; the web always shows the month, with the legend in its heading row. Arrows never go past the treatment. Spec 104:
 * the first and last day of each medication carry a label, and a row is as tall as its busiest day needs.
 */
export function TreatmentCalendar({ meds, selected, onSelect, today, variant, className }: TreatmentCalendarProps) {
  const desktop = variant === 'desktop'
  const { page, mode, toggle } = useCalendarPage(meds, selected, desktop)
  if (!page || !selected) return null
  return (
    <section
      aria-label="Calendario del tratamiento"
      className={`flex flex-col rounded-[22px] bg-surface shadow-[0_10px_28px_rgba(4,37,43,0.10)] ${desktop ? 'gap-3.5 p-5' : 'gap-2.5 p-3'} ${className ?? ''}`}
    >
      {desktop ? <WebHeader page={page} meds={meds} /> : <PhoneHeader page={page} />}
      <DayGrid rows={page.rows} meds={meds} selected={selected} today={today} desktop={desktop} onSelect={onSelect} />
      {!desktop && (
        <button
          type="button"
          aria-expanded={mode === 'month'}
          onClick={toggle}
          className="min-h-11 cursor-pointer self-center px-3.5 text-[15px] font-extrabold text-action"
        >
          {mode === 'week' ? 'Ver mes' : 'Ver semana'}
        </button>
      )}
    </section>
  )
}
