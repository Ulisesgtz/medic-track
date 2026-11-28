-- specs/082: bitacora de temperatura y sintomas durante la enfermedad (data-model.md). Dos tablas nuevas; no cambia ningun
-- dato existente. La app registra lo que el padre anota y nunca lo interpreta (Principio I).

-- Una fila por anotacion. child_id nulo = anotacion del titular (como consultations desde la spec 058); con valor, la llave
-- compuesta (child_id, account_id) hace que la base misma rechace otro hijo u otra cuenta. La temperatura va en decimas de
-- grado (385 = 38.5 C): el rango solo atrapa errores de captura, nunca es un umbral medico. El autor y quien corrigio son
-- nulables para que, al purgar una cuenta (spec 070), lo que escribio sobre hijos de otra familia se quede sin autor.
CREATE TABLE illness_log_entries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    account_id UUID NOT NULL REFERENCES accounts (id),
    child_id UUID NULL,
    recorded_at TIMESTAMPTZ NOT NULL,
    utc_offset_minutes SMALLINT NOT NULL,
    temperature_tenths SMALLINT NULL,
    measure_site TEXT NULL,
    note TEXT NULL,
    consultation_id UUID NULL REFERENCES consultations (id),
    created_by_account_id UUID NULL REFERENCES accounts (id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    corrected_by_account_id UUID NULL REFERENCES accounts (id),
    corrected_at TIMESTAMPTZ NULL,
    version INTEGER NOT NULL DEFAULT 1,
    FOREIGN KEY (child_id, account_id) REFERENCES children (id, account_id),
    CONSTRAINT illness_log_offset_range CHECK (utc_offset_minutes BETWEEN -840 AND 840),
    CONSTRAINT illness_log_temperature_range CHECK (temperature_tenths IS NULL OR temperature_tenths BETWEEN 300 AND 450),
    CONSTRAINT illness_log_measure_site CHECK (measure_site IS NULL OR measure_site IN ('axillary', 'oral', 'rectal', 'ear', 'forehead')),
    CONSTRAINT illness_log_site_needs_temperature CHECK (measure_site IS NULL OR temperature_tenths IS NOT NULL),
    CONSTRAINT illness_log_note_len CHECK (note IS NULL OR char_length(note) BETWEEN 1 AND 500),
    CONSTRAINT illness_log_correction_stamp CHECK (corrected_at IS NOT NULL OR corrected_by_account_id IS NULL)
);

CREATE INDEX idx_illness_log_child ON illness_log_entries (child_id, recorded_at DESC, id DESC) WHERE child_id IS NOT NULL;
CREATE INDEX idx_illness_log_person ON illness_log_entries (account_id, recorded_at DESC, id DESC) WHERE child_id IS NULL;
CREATE INDEX idx_illness_log_consultation ON illness_log_entries (consultation_id) WHERE consultation_id IS NOT NULL;

-- Los sintomas marcados en una anotacion (el catalogo de la spec 012). Borrar la anotacion borra sus sintomas.
CREATE TABLE illness_log_symptoms (
    entry_id UUID NOT NULL REFERENCES illness_log_entries (id) ON DELETE CASCADE,
    symptom_code TEXT NOT NULL REFERENCES symptoms (code),
    PRIMARY KEY (entry_id, symptom_code)
);
