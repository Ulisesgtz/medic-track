-- specs/115: las listas de rutinas de un hijo y de una persona piden también las pausadas y terminadas, así que los índices
-- parciales de las activas no les sirven y recorrían la tabla entera. Solo agrega índices.
CREATE INDEX idx_supplement_routines_child_kind ON supplement_routines (child_id, kind) WHERE child_id IS NOT NULL;
CREATE INDEX idx_supplement_routines_account_kind ON supplement_routines (account_id, kind);
