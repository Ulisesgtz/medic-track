const sample = 'flex h-[18px] w-[84px] shrink-0 items-center justify-center rounded-[9px] text-[12px] font-extrabold text-on-med'
const row = 'flex min-h-[34px] items-center gap-3'
const swatch = 'flex w-[84px] shrink-0 justify-center'

/**
 * "Cómo leer el calendario" (specs/022, 104): the key of the treatment calendar in the web design right column, under the
 * active treatment. A filled dot is a dose that was given, an empty one a dose not given (yet or never marked — it is not
 * always "sin registrar"), the pale pill a day inside the treatment, and (spec 104) the labels say where each medication
 * starts and ends. The phone design has its own list of medications instead.
 */
export function CalendarLegendCard() {
  return (
    <section aria-labelledby="calendar-legend-title" className="flex flex-col gap-2 rounded-[22px] bg-surface p-[18px] shadow-[0_8px_20px_rgba(4,37,43,0.07)]">
      <h2 id="calendar-legend-title" className="text-[18px] font-black text-ink">
        Cómo leer el calendario
      </h2>
      <ul className="flex flex-col gap-2 text-[14px] leading-[1.4] font-semibold text-body">
        <li className={row}>
          <span className={swatch}>
            <span aria-hidden="true" className="box-border h-3 w-3 rounded-full border-[2.5px] border-action bg-action" />
          </span>
          Punto relleno: dosis dada
        </li>
        <li className={row}>
          <span className={swatch}>
            <span aria-hidden="true" className="box-border h-3 w-3 rounded-full border-[2.5px] border-action" />
          </span>
          Punto vacío: dosis sin dar
        </li>
        <li className={row}>
          <span className={swatch}>
            <span aria-hidden="true" className="h-[26px] w-11 rounded-[9px] border border-hint-edge bg-hint" />
          </span>
          Píldora pálida: día dentro del tratamiento
        </li>
      </ul>
      <hr className="my-0.5 border-0 border-t border-hint-edge" />
      <ul className="flex flex-col gap-2 text-[14px] leading-[1.4] font-semibold text-body">
        <li className={row}>
          <span aria-hidden="true" className={`${sample} bg-med-1`}>
            Inicio
          </span>
          Inicio: el primer día del medicamento
        </li>
        <li className={row}>
          <span aria-hidden="true" className={`${sample} bg-med-2`}>
            Fin
          </span>
          Fin: el último día del medicamento
        </li>
        <li className={row}>
          <span aria-hidden="true" className={`${sample} bg-med-6`}>
            Un día
          </span>
          Un día: empieza y termina el mismo día
        </li>
      </ul>
      <p className="mt-1 text-[14px] leading-[1.5] font-semibold text-body">
        El color de la etiqueta es el del medicamento. Si hay varios el mismo día, la etiqueta lleva sus números, como en la leyenda. Si finalizas un tratamiento antes, el fin queda en el día en que lo finalizaste.
      </p>
    </section>
  )
}
