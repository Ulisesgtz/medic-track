# Contrato: logo único

## Archivos públicos

| Archivo | App (`frontend/public/`) | Sitio (`site/public/`) | Forma |
|---|---|---|---|
| `favicon.svg` | sí | sí | variante pequeña, placa cian |
| `icon-192.png`, `icon-512.png` | sí | sí | placa cian con esquinas redondeadas |
| `icon-maskable-512.png` | sí | no | cian hasta el borde, cápsula dentro del 80 % central |
| `apple-touch-icon.png` (180) | **nuevo** | **nuevo** | cian hasta el borde, sin transparencia |

- Los nombres que ya existen **no cambian**: hay correos enviados que apuntan a `/icon-192.png`.
- Los archivos de los dos proyectos son idénticos byte a byte.
- Nadie los edita a mano: `cd site && npm run brand` los escribe y actualiza `site/brand.lock.json`.
- `manifest.webmanifest` y `manifest-hijo.webmanifest`: mismos iconos con `?v=2`. `id`, `start_url` y `scope` **no cambian**: cambiarlos crearía otra app instalada.

## Componentes de la app

- `Logo({ size, variant, className })` conserva sus propiedades: cambia el dibujo, no quien lo usa.
- `Wordmark({ className })`, nuevo en `shared/ui`: el nombre como trazo, `aria-hidden`, del color del texto que lo contiene y con el alto que diga la clase. Sustituye las siete copias de `Pedi<span>Track</span>`.

| Lugar | Archivo |
|---|---|
| Registro (teléfono, web, Google) | `features/account-signup/{SignupPhone,SignupWeb,CompleteGoogleSignupPage}.tsx` |
| Inicio de sesión | `features/auth/AuthLayout.tsx` |
| Inicio y barra lateral | `features/home/{HomePage,ChildrenSidebar}.tsx` |
| Invitación | `features/family/InvitationPage.tsx` |
| Vista del médico (pantalla e impresa) | `features/doctorLink/viewer/ViewerHeader.tsx` |
| Cuenta en pausa | `features/account/DeletionPendingScreen.tsx` |
| Errores, sin conexión y mensajes | `shared/errorScreen/ErrorScreen.tsx`, `shared/offline/OfflineGate.tsx`, `shared/ui/MessagePage.tsx` |
| Dibujos de instalación del teléfono del hijo | `features/childDevice/phone/installArt.tsx` (toma `icon-192.png`) |
| Avisos | `features/reminders/notification.ts` (toma `icon-192.png`; el código no cambia) |
| PDF | `features/pdfExport/document/PageFrame.tsx` (icono y nombre) |
| Correo de invitación | `backend/internal/family/invitation_email.html` (icono por dirección; el nombre sigue en texto, de un solo color) |
| Pestaña y pantalla de inicio | `frontend/index.html`, los dos manifiestos |

Impresa, la vista del médico usa la versión de fondo claro aunque la app esté en modo oscuro.

## Pruebas que lo vigilan

1. Los dos `logoShape.ts` son iguales.
2. `brand.lock.json` coincide con la definición y con cada icono de los dos proyectos.
3. Ningún archivo de `frontend/src`, `frontend/public`, `site/src`, `site/public` ni la plantilla del correo contiene los trazos del logo anterior (`rx="11"` girado −45°, `M21 32V16a11`) ni `Pedi<span`.
4. `Logo` no escribe colores a mano y tiene nombre accesible; `Wordmark` no se anuncia.
5. Los manifiestos conservan `id`, `start_url` y `scope`, y todo icono que nombran existe.
