-- specs/095-medicamento-en-caso-de: un medicamento puede ser «en caso de» (por razón necesaria): lleva una indicación
-- escrita tal cual y no tiene frecuencia, duración, primera toma ni tomas programadas. Cada vez que alguien lo da se
-- registra en as_needed_doses (hora, nota y quién). Aditiva: los medicamentos que ya existen quedan 'scheduled'.

ALTER TABLE medications
    ADD COLUMN kind TEXT NOT NULL DEFAULT 'scheduled' CONSTRAINT medications_kind_valid CHECK (kind IN ('scheduled', 'as_needed')),
    ADD COLUMN indication TEXT NULL;

ALTER TABLE medications ALTER COLUMN frequency_hours DROP NOT NULL;
ALTER TABLE medications ALTER COLUMN duration_days DROP NOT NULL;

ALTER TABLE medications ADD CONSTRAINT medications_kind_shape CHECK (
    (kind = 'scheduled' AND frequency_hours IS NOT NULL AND duration_days IS NOT NULL AND indication IS NULL)
    OR
    (kind = 'as_needed' AND frequency_hours IS NULL AND duration_days IS NULL AND start_time IS NULL
        AND indication IS NOT NULL AND char_length(indication) BETWEEN 1 AND 200)
);

CREATE TABLE as_needed_doses (
    id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    medication_id          UUID NOT NULL REFERENCES medications (id),
    given_at               TIMESTAMPTZ NOT NULL,
    note                   TEXT NULL CHECK (note IS NULL OR char_length(note) BETWEEN 1 AND 200),
    recorded_by_account_id UUID NULL REFERENCES accounts (id),
    created_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at             TIMESTAMPTZ NULL
);

CREATE INDEX as_needed_doses_medication_given ON as_needed_doses (medication_id, given_at DESC, id);
