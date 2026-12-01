# Contrato del API: fotos cifradas en R2

**Las rutas y los cuerpos no cambian** (FR-020): las fotos se siguen mandando y recibiendo como `photoBase64` dentro de JSON en
las mismas rutas. Solo cambia dónde se guardan y aparece un error nuevo.

## Rutas afectadas

| Ruta | Cambio |
|---|---|
| `POST /children/{childId}/consultations`, `POST …/own-consultations` (crear) | Con foto: se cifra y sube antes de guardar. |
| `PUT /consultations/{consultationId}` (editar) | Foto nueva: se sube; la anterior va a la cola de borrados. |
| `GET /consultations/{consultationId}`, `GET …/photo` | La foto sale de R2 (o del bytea mientras dure la mudanza). |
| `POST /children/{childId}/vaccine-card-photos` | Igual que crear. |
| `GET /children/{childId}/vaccine-card-photos/{photoId}` | Igual que leer. |
| `DELETE /children/{childId}/vaccine-card-photos/{photoId}` | El objeto va a la cola de borrados. |
| `POST/PUT/DELETE /accounts/{accountId}/medicine-cabinet[/{itemId}]` | Igual (reemplazar o quitar → cola de borrados). |
| `GET /accounts/{accountId}/medicine-cabinet/{itemId}/photo` | Igual que leer. |
| `POST /accounts/{accountId}/data-export`, `POST /family/children-export` | El ZIP lee las fotos de R2; la extensión sale de `photo_type`. |

## Error nuevo

`503 photo_storage_unavailable` — el almacén de fotos no respondió al **guardar**. No se guardó nada (FR-010). Mensaje fijo, sin
datos; se registra en `error_logs` (el endpoint y el estado, como cualquier 5xx).

Al **leer**, si R2 no responde: `503 photo_storage_unavailable` en las rutas de la foto; el detalle de la consulta se devuelve
**sin** la foto y con `photoUnavailable: true` para que la pantalla diga «No se pudo cargar la foto.» (campo nuevo, opcional,
compatible hacia atrás).

## Comandos de operación

| Comando | Qué hace |
|---|---|
| `go run ./cmd/photos migrate [--apply] [--batch N]` | Mudanza de bytea a R2 (sin `--apply` solo cuenta). |
| `go run ./cmd/photos rekey [--apply]` | Vuelve a cifrar todo con la primera identidad. |
| `go run ./cmd/photos keygen` | Genera una identidad nueva (la privada se imprime una vez). |
| `backup photos` (dentro de `backup run`) | Copia diaria al bucket de respaldos y retención de 183 días. |
| `backup restore-photos [--apply]` | Restaura al bucket de fotos lo que la base restaurada nombra. |
