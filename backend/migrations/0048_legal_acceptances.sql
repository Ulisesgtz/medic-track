-- specs/111: aceptar los Terminos y el Aviso de privacidad
-- Una fila por aceptacion: los documentos, el consentimiento de datos de salud y las declaraciones de una vez, con las
-- versiones que la persona leyo y la fecha del servidor. Sin IP ni navegador (FR-017). Solo se agregan filas; la unica salida
-- es el borrado de la cuenta. legal_notice_seen es el juego de versiones cuyo aviso de cambio menor ya cerro (no es evidencia).
-- Solo aditiva y sin rellenar cuentas anteriores.
CREATE TABLE legal_acceptances (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    account_id UUID NOT NULL REFERENCES accounts (id),
    terms_version TEXT NOT NULL,
    privacy_version TEXT NOT NULL,
    consent_version TEXT NOT NULL,
    accepted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (account_id, terms_version, privacy_version, consent_version)
);

ALTER TABLE accounts ADD COLUMN legal_notice_seen TEXT NULL;
