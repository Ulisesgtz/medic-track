-- specs/062, cambio del dueño (2026-12-30): en el botiquín solo el nombre es obligatorio. Cantidad, unidad y caducidad pueden
-- quedar vacías. Solo relaja: la versión anterior de la API sigue guardando igual. Los CHECK de 0033 ya dejan pasar NULL.
-- El mes y el año de la caducidad van juntos, y sin mes no hay día.
ALTER TABLE medicine_cabinet_items
    ALTER COLUMN quantity DROP NOT NULL,
    ALTER COLUMN unit DROP NOT NULL,
    ALTER COLUMN expires_year DROP NOT NULL,
    ALTER COLUMN expires_month DROP NOT NULL,
    ADD CONSTRAINT medicine_cabinet_items_expiry_together CHECK (
        (expires_year IS NULL) = (expires_month IS NULL) AND (expires_month IS NOT NULL OR expires_day IS NULL)
    );
