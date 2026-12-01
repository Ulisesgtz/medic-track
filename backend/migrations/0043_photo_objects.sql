-- specs/084: las fotos (recetas, cartilla y botiquin) pueden vivir cifradas en un bucket de R2 en vez de en la base.
-- No cambia ningun dato existente: las columnas `photo` se quedan (la mudanza las vacia foto por foto, comprobada) y una
-- migracion posterior las quitara cuando produccion este mudada.

-- La referencia al objeto: `p/<uuid v4>` (sin cuenta, hijo ni salud en el nombre), los bytes de la imagen sin cifrar y su tipo.
ALTER TABLE consultations
    ADD COLUMN photo_object TEXT NULL UNIQUE,
    ADD COLUMN photo_size INTEGER NULL,
    ADD COLUMN photo_type TEXT NULL CHECK (photo_type IN ('jpeg', 'png', 'gif', 'webp', 'heic')),
    ADD CONSTRAINT consultations_photo_object_all_or_none
        CHECK ((photo_object IS NULL) = (photo_size IS NULL) AND (photo_object IS NULL) = (photo_type IS NULL)),
    ADD CONSTRAINT consultations_photo_object_or_bytes CHECK (photo_object IS NULL OR octet_length(photo) = 0);

ALTER TABLE vaccine_card_photos
    ADD COLUMN photo_object TEXT NULL UNIQUE,
    ADD COLUMN photo_size INTEGER NULL,
    ADD COLUMN photo_type TEXT NULL CHECK (photo_type IN ('jpeg', 'png', 'gif', 'webp', 'heic')),
    ADD CONSTRAINT vaccine_card_photos_photo_object_all_or_none
        CHECK ((photo_object IS NULL) = (photo_size IS NULL) AND (photo_object IS NULL) = (photo_type IS NULL)),
    DROP CONSTRAINT vaccine_card_photos_photo_check,
    ADD CONSTRAINT vaccine_card_photos_photo_object_or_bytes CHECK (
        (photo_object IS NULL AND octet_length(photo) > 0) OR (photo_object IS NOT NULL AND octet_length(photo) = 0));

ALTER TABLE medicine_cabinet_items
    ADD COLUMN photo_object TEXT NULL UNIQUE,
    ADD COLUMN photo_size INTEGER NULL,
    ADD COLUMN photo_type TEXT NULL CHECK (photo_type IN ('jpeg', 'png', 'gif', 'webp', 'heic')),
    ADD CONSTRAINT medicine_cabinet_items_photo_object_all_or_none
        CHECK ((photo_object IS NULL) = (photo_size IS NULL) AND (photo_object IS NULL) = (photo_type IS NULL)),
    ADD CONSTRAINT medicine_cabinet_items_photo_object_or_bytes CHECK (photo_object IS NULL OR photo IS NULL);

-- La cola de borrados: reemplazar, quitar o borrar una foto (y la purga de una cuenta) inserta aqui el nombre viejo en la
-- misma transaccion; un proceso del API borra el objeto en R2. Sin datos de la cuenta.
CREATE TABLE photo_object_deletions (
    object_key TEXT PRIMARY KEY,
    due_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    attempts INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Lo que el servicio de respaldos copio del bucket de fotos y desde cuando dejo de existir en el (183 dias y se borra la copia).
CREATE TABLE photo_backup_copies (
    object_key TEXT PRIMARY KEY,
    copied_at TIMESTAMPTZ NOT NULL,
    missing_since TIMESTAMPTZ NULL
);
