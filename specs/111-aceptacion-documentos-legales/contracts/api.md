# Contrato del API

Errores con el sobre de siempre, `{ "error", "message" }`. Todo pasa por `httpx.Responder` y lleva su documentación Swagger.

## `GET /legal/current` — pública

Lo que hace falta para pintar las casillas. Las dos rutas públicas llevan el límite de peticiones común.

```json
{
  "terms":   { "version": "2027-02-01", "publishedOn": "2027-02-01", "draft": false },
  "privacy": { "version": "2027-02-01", "publishedOn": "2027-02-01", "draft": false },
  "consent": {
    "version": "2027-02-01",
    "documents": "Leí y acepto los [Términos y condiciones](/terminos) y el [Aviso de privacidad](/aviso-de-privacidad).",
    "healthData": "…",
    "declaration": "…"
  }
}
```

## `GET /legal/documents/{document}` — pública

`document` es `terms` o `privacy`; otro valor, 404 `legal_document_not_found`. Siempre la versión vigente.

```json
{ "document": "terms", "version": "2027-02-01", "publishedOn": "2027-02-01", "draft": false, "markdown": "## 1. Quiénes somos…" }
```

## Objeto `legalAcceptance`

```json
{
  "termsVersion": "2027-02-01",
  "privacyVersion": "2027-02-01",
  "consentVersion": "2027-02-01",
  "acceptsDocuments": true,
  "consentsHealthData": true,
  "declaresAdultAndAuthority": true
}
```

| Caso | Respuesta |
|---|---|
| Falta el objeto | 400 `legal_acceptance_required`, `message`: «Actualiza la app para crear tu cuenta.» |
| Algún valor no es `true` | 400 `legal_acceptance_incomplete` |
| Alguna versión no es la vigente | 409 `legal_version_outdated` |

## `POST /accounts` — cambia

Agrega `legalAcceptance`, obligatorio. Orden: sesión → cuerpo → **la sesión ya tiene cuenta: 200 como hoy** → aceptación →
correo → vincular una cuenta anterior (guarda la aceptación) → crear la cuenta, los hijos y la aceptación juntos (201).

El 409 ahora tiene dos motivos, `email_already_exists` y `legal_version_outdated`: la app debe mirar `error`, no solo el
número.

## `POST /accounts/{accountId}/legal-acceptance` — con sesión, solo el dueño

Cuerpo: el objeto de arriba. Repetirlo devuelve la primera fecha.

- 200: el objeto `legal` de la cuenta (abajo), ya en `accepted`.
- 400 y 409 de la tabla (sin el objeto, el mensaje es el de una petición incompleta); 401 sin sesión; 403 de otra cuenta;
  409 `account_deletion_pending` si la cuenta está en pausa.

## `PUT /accounts/{accountId}/legal-notice` — con sesión, solo el dueño

Marca como visto el aviso de cambio menor de las versiones vigentes. Sin cuerpo. 204, también si ya estaba visto.

## Toda respuesta de cuenta — agrega `legal`

```json
{
  "legal": {
    "status": "outdated",
    "acceptedAt": "2027-02-03T18:04:05Z",
    "termsVersion": "2027-02-01",
    "privacyVersion": "2027-02-01",
    "changes": [
      { "document": "privacy", "version": "2027-06-10", "material": true, "summary": "Agregamos un proveedor de…" }
    ]
  }
}
```

- `status`: `never`, `outdated` o `accepted`. `acceptedAt` y las versiones son de la última aceptación; nulas con `never`.
- `changes`: con `outdated`, los cambios desde lo que aceptó; con `accepted`, los menores que aún no cierra; con `never`,
  vacío. Un cambio en las casillas aparece con `document: "consent"`.
- Los clientes anteriores ignoran el campo.

## Guarda: 409 `legal_acceptance_pending`

En toda ruta con sesión, después de `account_deletion_pending`, si la cuenta está en `never` u `outdated`. No se escribe en
`error_logs`. Rutas permitidas: las de [research.md](../research.md), R4. Una sesión sin cuenta pasa.

Entre ellas están dos de la spec 045, **sin cambios en su contrato**: `GET /accounts/{accountId}/subscription` y
`POST /accounts/{accountId}/subscription/cancel`. `POST /accounts/{accountId}/subscription` (contratar) sí responde 409. Donde el
cobro no está configurado esas rutas no existen; la app toma ese 404 como «no hay suscripción».

## Configuración

| Variable | Dónde | Efecto |
|---|---|---|
| `LEGAL_ALLOW_DRAFTS` | Solo DEV | `true` deja arrancar el API con un borrador vigente. Sin ella solo arranca en desarrollo local. **Nunca en producción** |
