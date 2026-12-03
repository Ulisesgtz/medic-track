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
    expect(meds[5]).toEqual({ name: 'VANNAIR', frequencyHours: '12', durationDays: undefined })
  })

  it('does not turn months into days', () => {
    expect(extractMedications(READING)[5].durationDays).toBeUndefined()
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
