// Reglas de las marcas de inicio y fin del calendario del tratamiento (PediTrack).
// Entrada: meds = [{ n, name, color, s, e, how?, hollow? }] con s y e como fechas (aquí, día del mes).
// `e` es SIEMPRE el último día con toma: si se finaliza antes, e = día en que se finalizó; si se recorre, e = nueva última toma.

export const ALTURA = {
  telefono: { base: 56, porEtiqueta: 18 },   // 56, 73, 91, 109
  web:      { base: 60, porEtiqueta: 21 },   // 60, 76, 97, 118
};
export const alturaFila = (k, plataforma) => k === 0 ? ALTURA[plataforma].base : 55 + ALTURA[plataforma].porEtiqueta * k;

// Etiquetas de un día, en este orden: Inicio, Fin, Un día. Una por tipo, nunca una por medicamento.
export function etiquetasDelDia(meds, dia) {
  const dentro = meds.filter(m => dia >= m.s && dia <= m.e);
  const ini = dentro.filter(m => m.s === dia && m.e !== dia);
  const fin = dentro.filter(m => m.e === dia && m.s !== dia);
  const uno = dentro.filter(m => m.s === dia && m.e === dia);
  return [['inicio', ini], ['fin', fin], ['unDia', uno]].filter(([, ms]) => ms.length);
}

// Todas las píldoras de la misma fila (semana) usan el mismo alto: k = máximo de etiquetas de sus 7 días.
export const etiquetasPorFila = (meds, dias) => Math.max(0, ...dias.map(d => etiquetasDelDia(meds, d).length));

export const textoEtiqueta = (tipo, ms, plataforma) => {
  const base = { inicio: 'Inicio', fin: 'Fin', unDia: 'Un día' }[tipo];
  return plataforma === 'web' ? base + ' ' + ms.map(m => m.n).join('·') : base;   // la web agrega números
};

// Fondo: un color, o tiras iguales en el orden de medicamento (el mismo orden de los puntos).
export const fondoEtiqueta = ms => ms.length === 1 ? ms[0].color :
  `linear-gradient(90deg,${ms.map((m, i) => `${m.color} ${(i * 100 / ms.length).toFixed(2)}% ${((i + 1) * 100 / ms.length).toFixed(2)}%`).join(',')})`;

// aria-label de la píldora: fecha, hoy, elegido, inicio de…, fin de…, inicio y fin de…
export function ariaDia(meds, dia, { hoy, elegido, fecha }) {
  const y = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' y ' + a[a.length - 1];
  const dentro = meds.filter(m => dia >= m.s && dia <= m.e);
  const p = [fecha];
  if (hoy && dentro.length) p.push('hoy');
  if (elegido) p.push('elegido');
  const ini = dentro.filter(m => m.s === dia && m.e !== dia), fin = dentro.filter(m => m.e === dia && m.s !== dia), uno = dentro.filter(m => m.s === dia && m.e === dia);
  if (ini.length) p.push('inicio de ' + y(ini.map(m => m.name)));
  if (fin.length) p.push('fin de ' + y(fin.map(m => m.name + (m.how === 'finalizado' ? ' (finalizado)' : ''))));
  if (uno.length) p.push('inicio y fin de ' + y(uno.map(m => m.name)));
  return p.join(', ');
}
