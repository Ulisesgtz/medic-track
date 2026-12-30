-- specs/062, cambio del dueño (2026-12-30): dos unidades más en el botiquín, sobres (sachet) y ampolletas (ampoule).
-- Solo amplía lo que se acepta.
ALTER TABLE medicine_cabinet_items
    DROP CONSTRAINT medicine_cabinet_items_unit,
    ADD CONSTRAINT medicine_cabinet_items_unit CHECK (unit IN ('box', 'tablet', 'bottle', 'sachet', 'ampoule', 'ml'));
