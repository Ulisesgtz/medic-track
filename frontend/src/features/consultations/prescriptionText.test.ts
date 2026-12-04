import { describe, it, expect } from 'vitest'
import { extractMedications, extractPrescriptionHints } from './prescriptionText'

const READING = `DR. Alejandro Sedano Ramos D.G.P. Alergias 8288505 D.P.E. 101126
Nombre: MATEO PEREZ LOPEZ Fecha: 11 NOV 23
EDAD: 5A PESO: 19.5 K TALLA: 118 CM
1. MOTRIN SUSPENSION INFANTIL: 7 ML ORAL CADA 8 HRS: FIEBRE
2. KLARICID 12H SUSPENSION 250 MG: 3ML ORAL CADA 12 HRS: 8 DIAS
3. SENSIDEX SOLUCION: 5ML ORAL CADA 24 HRS: 8 DIAS
4. SINUS RINSE NEIL MED: LAVAR NARIZ CADA 12 HRS ESPERAR 5 MINUTOS LIMPIAR NARIZ Y
DESPUES
5. RINELON SOLUCION APLICAR EN NARIZ 8 AM DESPUES DEL LAVADO NASAL: 3 MESES
6. VANNAIR 160/4.5 MCG AEROSOL: UNA INHALACION CADA 12 HRS: 3 MESES AEROCHAMBER
INFANTIL
7. MOTRIN SUSPENSION INFANTIL 7 ML ORAL CADA 8 HRS FIEBRE`

describe('prescriptionText', () => {
  it('reads the seven medications of a printed prescription with colons after the names', () => {
    const meds = extractMedications(READING)
    expect(meds).toHaveLength(7)
    expect(meds[0]).toEqual({ name: 'MOTRIN SUSPENSION INFANTIL', frequencyHours: '8', durationDays: undefined })
    expect(meds[1]).toEqual({ name: 'KLARICID', frequencyHours: '12', durationDays: '8' })
    expect(meds[2]).toEqual({ name: 'SENSIDEX SOLUCION', frequencyHours: '24', durationDays: '8' })
    expect(meds[3]).toMatchObject({ name: 'SINUS RINSE NEIL MED', frequencyHours: '12' })
    expect(meds[5]).toEqual({ name: 'VANNAIR', frequencyHours: '12', durationDays: '90' })
  })

  it('turns months into 30 days and ignores other units', () => {
    const meds = extractMedications(READING)
    expect(meds[4].durationDays).toBe('90')
    expect(meds[3].durationDays).toBeUndefined() // 5 MINUTOS is not a duration
    expect(meds[6].durationDays).toBeUndefined()
  })

  it('converts weeks and months written after por/durante, and reads days as they are', () => {
    expect(extractMedications('1. AMOXICILINA 500MG cada 8 horas por 2 semanas')[0].durationDays).toBe('14')
    expect(extractMedications('Paracetamol 500mg cada 6 hrs durante 1 mes')[0].durationDays).toBe('30')
    expect(extractMedications('Paracetamol 500mg cada 6 hrs por 10 días')[0].durationDays).toBe('10')
    expect(extractMedications('Paracetamol 500mg cada 6 hrs por 2 MESES')[0].durationDays).toBe('60')
  })

  it('still reads "por N días" and the unnumbered fallback', () => {
    expect(extractMedications('1. AMOXICILINA 500MG cada 8 horas por 7 días')[0]).toMatchObject({ name: 'AMOXICILINA', frequencyHours: '8', durationDays: '7' })
    expect(extractMedications('Paracetamol 500mg cada 6 hrs durante 3 dias')[0]).toMatchObject({ name: 'Paracetamol', frequencyHours: '6', durationDays: '3' })
  })

  it('takes the doctor up to an abbreviation like D.G.P.', () => {
    expect(extractPrescriptionHints(READING).doctorName).toBe('Alejandro Sedano Ramos')
  })

  it('keeps reading a doctor with no abbreviation, and none when there is no name', () => {
    expect(extractPrescriptionHints('Dra. María López Pérez').doctorName).toBe('María López Pérez')
    expect(extractPrescriptionHints('Dr. 1234').doctorName).toBeUndefined()
  })

  it('reads a month-name date after "Fecha", in any case and year length', () => {
    expect(extractPrescriptionHints(READING).consultDate).toBe('2023-11-11')
    expect(extractPrescriptionHints('Fecha: 3 ene 2024').consultDate).toBe('2024-01-03')
    expect(extractPrescriptionHints('fecha 15 de Septiembre de 2023').consultDate).toBe('2023-09-15')
  })

  it('prefers the labeled date over a loose one, and reads loose numeric and named dates', () => {
    expect(extractPrescriptionHints('Nac 01/02/2020 Fecha: 11 NOV 23').consultDate).toBe('2023-11-11')
    expect(extractPrescriptionHints('Fecha: 05/03/24').consultDate).toBe('2024-03-05')
    expect(extractPrescriptionHints('visita 11 nov 2023').consultDate).toBe('2023-11-11')
    expect(extractPrescriptionHints('sin fecha').consultDate).toBeUndefined()
  })
})

// specs/095 (US4): the reading only PROPOSES «en caso de»; the parent confirms it in the form.
describe('prescriptionText — «en caso de»', () => {
  it('proposes the kind and the indication, and no schedule, for «EN CASO DE»', () => {
    const [med] = extractMedications('1. MOTRIN SUSP. 5 ML EN CASO DE FIEBRE')

    expect(med).toMatchObject({ name: 'MOTRIN SUSP.', asNeeded: true, indication: 'EN CASO DE FIEBRE' })
    expect(med.frequencyHours).toBeUndefined()
    expect(med.durationDays).toBeUndefined()
  })

  it("keeps the doctor's interval as text inside the indication, proposes no schedule and stops at the end of the line", () => {
    const [med] = extractMedications('1. PARACETAMOL C/8 HRS SI HAY DOLOR\n2. AMOXICILINA 500 MG cada 8 horas por 7 días')

    expect(med).toMatchObject({ name: 'PARACETAMOL', asNeeded: true, indication: 'C/8 HRS SI HAY DOLOR' })
    expect(med.frequencyHours).toBeUndefined()
    expect(med.durationDays).toBeUndefined()
  })

  it('keeps «cada 6 horas» written right before the phrase, and does not reach back over other words', () => {
    expect(extractMedications('1. IBUPROFENO cada 6 horas en caso de fiebre')[0].indication).toBe('cada 6 horas en caso de fiebre')
    expect(extractMedications('1. IBUPROFENO 5 ML cada 6 horas por 3 días en caso de fiebre')[0].indication).toBe('en caso de fiebre')
  })

  it('finds the phrase with several spaces between its words, and keeps the original text', () => {
    expect(extractMedications('1. PARACETAMOL 500 MG SI  HAY DOLOR')[0]).toMatchObject({ asNeeded: true, indication: 'SI  HAY DOLOR' })
    expect(extractMedications('1. MOTRIN EN   CASO  DE FIEBRE')[0]).toMatchObject({ name: 'MOTRIN', asNeeded: true, indication: 'EN   CASO  DE FIEBRE' })
    expect(extractMedications('1. LORATADINA por razón  necesaria')[0]).toMatchObject({ asNeeded: true })
  })

  it('reads the other phrases without caring for accents or case', () => {
    expect(extractMedications('1. SALBUTAMOL PRN')[0]).toMatchObject({ name: 'SALBUTAMOL', asNeeded: true, indication: 'PRN' })
    expect(extractMedications('1. KETOROLACO SOS')[0]).toMatchObject({ asNeeded: true, indication: 'SOS' })
    expect(extractMedications('1. IBUPROFENO si presenta fiebre')[0]).toMatchObject({ asNeeded: true, indication: 'si presenta fiebre' })
    expect(extractMedications('1. LORATADINA por razón necesaria')[0]).toMatchObject({ asNeeded: true, indication: 'por razón necesaria' })
  })

  it('also reads it from an unnumbered «NAME ### mg» reading', () => {
    expect(extractMedications('PARACETAMOL 500 mg si hay dolor')[0]).toMatchObject({ name: 'PARACETAMOL', asNeeded: true, indication: 'si hay dolor' })
  })

  it('keeps the indication within 200 characters', () => {
    const [med] = extractMedications(`1. MOTRIN en caso de ${'x'.repeat(300)}`)

    expect(med.indication).toHaveLength(200)
  })

  it('does not change a medication with a schedule, nor match inside another word', () => {
    expect(extractMedications('1. AMOXICILINA 500 MG cada 8 horas por 7 días')[0]).toEqual({ name: 'AMOXICILINA', frequencyHours: '8', durationDays: '7' })
    for (const text of ['1. ROSAS', '1. CASOS 5 ML CADA 8 HRS', '1. PRNX 5 ML', '1. ASOSA 5 ML']) {
      expect(extractMedications(text)[0]?.asNeeded).toBeUndefined()
    }
  })
})
