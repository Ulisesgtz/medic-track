// Los tres hijos inventados de la ficha de ejemplo de la portada (spec 112, data-model.md), con los textos del mock. El primero
// es el que sale elegido. Solo hay datos anotados: ni percentiles, ni valoraciones, ni colores de aviso (FR-014, FR-015).

export interface SampleChild {
  id: 'mateo' | 'sofia' | 'leo'
  name: string
  age: string
  lastVaccine: string
  lastMeasure: string
  allergies: string
  lastVisit: string
}

export const SAMPLE_CHILDREN: SampleChild[] = [
  { id: 'mateo', name: 'Mateo', age: '2 años 10 meses', lastVaccine: 'Influenza, 9 nov 2026', lastMeasure: '13.6 kg y 94 cm', allergies: 'Cacahuate', lastVisit: 'Dra. Pérez, 26 dic 2026' },
  { id: 'sofia', name: 'Sofía', age: '6 años 1 mes', lastVaccine: 'Influenza, 9 nov 2026', lastMeasure: '20.4 kg y 115 cm', allergies: 'Nada anotado', lastVisit: 'Dra. Pérez, 14 sep 2026' },
  { id: 'leo', name: 'Leo', age: '5 meses', lastVaccine: 'Rotavirus, 30 nov 2026', lastMeasure: '7.1 kg y 65 cm', allergies: 'Nada anotado', lastVisit: 'Dr. Ruiz, 30 nov 2026' },
]
