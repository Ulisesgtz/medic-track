// The texts of specs/111 (contracts/ui.md). The three checkbox sentences are not here: they come from the server, with their version.

export const PRIVACY_EMAIL = 'privacidad@pedi-track.com'

export const LEGAL = {
  fields: {
    title: 'Antes de crear tu cuenta',
    // The name of the group where its heading doesn't apply (the acceptance request).
    groupName: 'Tu aceptación',
    missing: 'Marca esta casilla para continuar.',
    loading: 'Cargando los documentos',
    failed: 'No pudimos cargar los documentos.',
    retry: 'Reintentar',
    changed: 'Los documentos cambiaron mientras llenabas el formulario. Revísalos y acéptalos de nuevo.',
    rejected: 'No pudimos registrar tu aceptación. Revisa las casillas e inténtalo de nuevo.',
  },
  google: {
    before: 'Antes de crear tu cuenta con Google te pediremos aceptar los ',
    terms: 'Términos',
    between: ' y el ',
    privacy: 'Aviso de privacidad',
    after: '.',
  },
  documents: {
    terms: 'Términos y condiciones',
    privacy: 'Aviso de privacidad',
    version: (date: string) => `Versión del ${date}`,
    draft: 'Borrador para revisión legal: un abogado debe revisarlo antes de publicarse.',
    close: 'Cerrar',
    loading: 'Cargando el documento',
    failed: 'No pudimos cargar el documento.',
    retry: 'Reintentar',
    backToAccount: '← Mi cuenta',
    backToLogin: '← Iniciar sesión',
  },
  request: {
    titleNever: 'Antes de seguir usando PediTrack',
    titleOutdated: 'Actualizamos nuestros documentos',
    intro: 'Para seguir usando PediTrack, revísalos y acéptalos.',
    changesTitle: 'Qué cambió',
    /** What a change in the boxes themselves is called: it is in neither document. */
    consentChange: 'Texto de aceptación',
    accept: 'Aceptar y continuar',
    saveFailed: 'No pudimos guardar tu aceptación. Revisa tu conexión e inténtalo de nuevo.',
    keepsWorking: 'Tus recordatorios y el acceso de tu familia siguen funcionando.',
    declineTitle: '¿No quieres aceptar?',
    download: 'Descargar mis datos',
    remove: 'Eliminar mi cuenta',
    logout: 'Cerrar sesión',
    subscriptionTitle: 'Tu suscripción',
    deletionCancelsIt: 'Eliminar tu cuenta también la cancela.',
    subscriptionLoading: 'Revisando tu suscripción',
    subscriptionFailed: 'No pudimos revisar tu suscripción.',
    retry: 'Reintentar',
    cancelElsewhere: 'También puedes cancelarla en Mercado Pago.',
  },
  notice: {
    label: 'Cambios en los documentos',
    updated: {
      terms: 'Actualizamos los Términos y condiciones: ',
      privacy: 'Actualizamos el Aviso de privacidad: ',
      consent: 'Actualizamos el texto de aceptación: ',
    },
    read: 'Leer',
    close: 'Cerrar',
  },
  card: {
    title: 'Términos y privacidad',
    acceptedOn: (date: string) => `Los aceptaste el ${date}.`,
    withdraw: `Para retirar tu consentimiento, elimina tu cuenta o escríbenos a ${PRIVACY_EMAIL}.`,
  },
} as const
