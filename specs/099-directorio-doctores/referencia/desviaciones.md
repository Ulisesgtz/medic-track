# Desviaciones del mock — Directorio de doctores

Mock: `Directorio de doctores PediTrack.dc.html` (Claude Design, 2026-12-04, estados A–H). Lista inicial del plan; se completa al
medir la app contra el mock antes de terminar.

| # | Dónde | Mock | App | Motivo | Estado |
|---|---|---|---|---|---|
| 1 | C2 y D1: errores de campo | Tinta y negrita con borde de 2 px, sin rojo | Igual que el mock | El sistema tiene hoy **dos rojos** (`--color-error` en la ficha; `text-red-700` en citas y botiquín). El mock pide una sola regla. | **Pendiente del dueño**: ¿errores sin rojo en todas las pantallas, o el rojo del token en todas? |
| 2 | G: entrada del inicio | Fila «Doctores» en «Lo demás» debajo de una fila «Botiquín» | Fila «Doctores» en «Lo demás» (después de «Familia»); el botiquín sigue entrando por «Checa tus medicamentos» | «Lo demás» no tiene fila del botiquín (el mock lo supuso) | Por aprobar |
| 3 | H: plan gratuito | Marca «Plan completo» en «+ Agregar doctor» | No se construye | Decisión del dueño del 2026-12-04: cualquier plan | Cerrada |
| 4 | B: filas compactas de consultas | Supuestas por el diseño | Las filas compactas del detalle del hijo (spec 056) con el chip del sujeto y el resumen de síntomas | El diseño dijo no haber tenido esa pantalla abierta | Por medir |
| 5 | B: sección vacía | Línea punteada «neutral» sin texto exacto | «Sin citas por venir con este doctor.» / «Aún no hay consultas ligadas a este doctor.» | El mock no da el texto | Por aprobar |
| 6 | B2: «puedes volver a agregarla» | Femenino (la doctora del ejemplo) | «agregarlo» genérico | La app no sabe el género del doctor | Por aprobar |
| 7 | Decisiones: «el único color es el verde del botón sólido» | Botón sólido verde | Botón sólido en `action` (`#0e7490`) como el resto de la app | El sistema no tiene botón sólido verde; probable descripción equivocada del diseño | Por medir |
