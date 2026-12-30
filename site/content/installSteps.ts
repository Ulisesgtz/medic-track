// Los pasos para instalar la app (spec 112; referencia/Instalar*). Las palabras de iPhone son las de la app
// (frontend/src/features/firstUse/firstUseText.ts). `{app}` es la dirección de la APP (appOrigin), no la del sitio.

/** El dibujo de cada paso (src/ui/art/install.tsx). */
export type InstallArtKind = 'ios-site' | 'ios-share' | 'ios-menu' | 'home' | 'android-site' | 'android-dots' | 'android-menu'

export interface InstallStep {
  title: string
  text: string
  art: InstallArtKind
}

export interface InstallPhone {
  /** El ancla publicada (`/instalar#iphone`). */
  id: 'iphone' | 'android'
  title: string
  lead: string
  steps: InstallStep[]
}

const LAST_STEP: InstallStep = { title: 'Ábrela', text: 'Encuentra el icono de PediTrack en tu pantalla de inicio.', art: 'home' }

export const INSTALL_PHONES: InstallPhone[] = [
  {
    id: 'iphone',
    title: 'iPhone (Safari)',
    lead: 'Usa Safari para que aparezca la opción de agregar a la pantalla de inicio.',
    steps: [
      { title: 'Abre el sitio', text: 'Entra a {app} desde Safari.', art: 'ios-site' },
      { title: 'Toca Compartir', text: 'Es el botón con una flecha hacia arriba, en la barra de abajo.', art: 'ios-share' },
      { title: 'Agrega a inicio', text: 'Elige «Agregar a pantalla de inicio» y confirma.', art: 'ios-menu' },
      LAST_STEP,
    ],
  },
  {
    id: 'android',
    title: 'Android (Chrome)',
    lead: 'Usa Chrome para ver la opción de instalar.',
    steps: [
      { title: 'Abre el sitio', text: 'Entra a {app} desde Chrome.', art: 'android-site' },
      { title: 'Abre el menú', text: 'Toca los tres puntos, arriba a la derecha.', art: 'android-dots' },
      { title: 'Instala la app', text: 'Elige «Instalar app» o «Agregar a pantalla de inicio» y confirma.', art: 'android-menu' },
      LAST_STEP,
    ],
  },
]
