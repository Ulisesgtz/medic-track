-- specs/105: liga de solo lectura para el pediatra
-- Una liga que la familia da a un pediatra: ve solo las secciones elegidas de UN hijo, sin cuenta, hasta que vence o se corta.
-- Solo aditiva: una tabla nueva. Los datos del hijo no se copian; la vista los lee al dia. Solo se guarda la huella (SHA-256)
-- del identificador de la liga, nunca el identificador.
CREATE TABLE doctor_links (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    child_id UUID NOT NULL,
    account_id UUID NOT NULL,
    token_hash BYTEA NOT NULL UNIQUE,
    sections TEXT[] NOT NULL,
    note TEXT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    created_by UUID NULL REFERENCES accounts (id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    last_opened_at TIMESTAMPTZ NULL,
    revoked_at TIMESTAMPTZ NULL,
    revoked_by UUID NULL REFERENCES accounts (id) ON DELETE SET NULL,
    -- La llave compuesta hace que la base misma rechace otro hijo u otra cuenta duena; borrar el hijo borra sus ligas.
    FOREIGN KEY (child_id, account_id) REFERENCES children (id, account_id) ON DELETE CASCADE,
    CONSTRAINT doctor_links_token_hash_len CHECK (octet_length(token_hash) = 32),
    CONSTRAINT doctor_links_sections CHECK (
        cardinality(sections) BETWEEN 1 AND 4
        AND sections <@ ARRAY['consultations', 'record', 'vaccinations', 'growth']::TEXT[]
    ),
    CONSTRAINT doctor_links_note_len CHECK (note IS NULL OR char_length(note) BETWEEN 1 AND 60),
    CONSTRAINT doctor_links_expires_after_created CHECK (expires_at > created_at),
    CONSTRAINT doctor_links_revoked_after_created CHECK (revoked_at IS NULL OR revoked_at >= created_at)
);

CREATE INDEX idx_doctor_links_child ON doctor_links (child_id, created_at DESC);
