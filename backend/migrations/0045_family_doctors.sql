-- Directorio de doctores de la familia (specs/099-directorio-doctores, data-model.md). Solo agrega: una tabla nueva y una
-- columna opcional en cada una de dos tablas existentes.
-- El directorio es de la cuenta duena de la familia (account_id), como el botiquin: lo ve la familia y lo cambian la duena y
-- sus Tutores (access.OnAccount). Los textos son lo que la familia escribio: la app los guarda y nunca los interpreta.
-- Quitar un doctor lo borra de verdad; las consultas y citas que lo ligaban conservan el nombre escrito (doctor_name) y su
-- doctor_id pasa a NULL.
CREATE TABLE family_doctors (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    account_id UUID NOT NULL REFERENCES accounts (id),
    name TEXT NOT NULL,
    specialty TEXT NULL,
    phone1 TEXT NULL,
    phone1_label TEXT NULL,
    phone2 TEXT NULL,
    phone2_label TEXT NULL,
    place TEXT NULL,
    address TEXT NULL,
    maps_url TEXT NULL,
    note TEXT NULL,
    created_by_account_id UUID NULL REFERENCES accounts (id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_by_account_id UUID NULL REFERENCES accounts (id),
    updated_at TIMESTAMPTZ NULL,
    CONSTRAINT family_doctors_name_len CHECK (char_length(btrim(name)) BETWEEN 1 AND 200),
    CONSTRAINT family_doctors_specialty_len CHECK (char_length(specialty) <= 80),
    CONSTRAINT family_doctors_phone1_len CHECK (char_length(phone1) <= 30),
    CONSTRAINT family_doctors_phone1_label_len CHECK (char_length(phone1_label) <= 30),
    CONSTRAINT family_doctors_phone2_len CHECK (char_length(phone2) <= 30),
    CONSTRAINT family_doctors_phone2_label_len CHECK (char_length(phone2_label) <= 30),
    CONSTRAINT family_doctors_phone1_label_needs_phone CHECK (phone1_label IS NULL OR phone1 IS NOT NULL),
    CONSTRAINT family_doctors_phone2_needs_phone1 CHECK (phone2 IS NULL OR phone1 IS NOT NULL),
    CONSTRAINT family_doctors_phone2_label_needs_phone CHECK (phone2_label IS NULL OR phone2 IS NOT NULL),
    CONSTRAINT family_doctors_place_len CHECK (char_length(place) <= 200),
    CONSTRAINT family_doctors_address_len CHECK (char_length(address) <= 300),
    CONSTRAINT family_doctors_maps_url_len CHECK (char_length(maps_url) <= 500),
    CONSTRAINT family_doctors_note_len CHECK (char_length(note) <= 500),
    -- Quien edito puede quedar sin nombre si su cuenta se elimina (spec 070): lo editado conserva su fecha.
    CONSTRAINT family_doctors_updated_together CHECK (updated_by_account_id IS NULL OR updated_at IS NOT NULL)
);

CREATE INDEX idx_family_doctors_account ON family_doctors (account_id);

ALTER TABLE consultations
    ADD COLUMN doctor_id UUID NULL REFERENCES family_doctors (id) ON DELETE SET NULL;
CREATE INDEX idx_consultations_doctor ON consultations (doctor_id) WHERE doctor_id IS NOT NULL;

ALTER TABLE consultation_appointments
    ADD COLUMN doctor_id UUID NULL REFERENCES family_doctors (id) ON DELETE SET NULL;
CREATE INDEX idx_consultation_appointments_doctor ON consultation_appointments (doctor_id) WHERE doctor_id IS NOT NULL;
