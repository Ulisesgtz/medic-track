-- specs/103: documentos y estudios por hijo y del titular (data-model.md). Tres tablas nuevas; no cambia ningun dato
-- existente. La app guarda lo que la familia sube y nunca lo interpreta (Principio I).

-- Un documento de un hijo (child_id con valor) o del titular (child_id nulo, account_id = la persona). La llave compuesta
-- (child_id, account_id) hace que la base rechace otro hijo u otra cuenta. Autor y quien corrigio son nulables para que, al
-- purgar una cuenta (spec 070), lo que escribio sobre hijos de otra familia se quede sin autor.
CREATE TABLE documents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    account_id UUID NOT NULL REFERENCES accounts (id),
    child_id UUID NULL,
    title TEXT NOT NULL,
    doc_type TEXT NOT NULL,
    study_date DATE NOT NULL,
    place TEXT NULL,
    note TEXT NULL,
    created_by_account_id UUID NULL REFERENCES accounts (id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    corrected_by_account_id UUID NULL REFERENCES accounts (id),
    corrected_at TIMESTAMPTZ NULL,
    version INTEGER NOT NULL DEFAULT 1,
    FOREIGN KEY (child_id, account_id) REFERENCES children (id, account_id),
    CONSTRAINT documents_title_len CHECK (char_length(title) BETWEEN 1 AND 120),
    CONSTRAINT documents_type CHECK (doc_type IN ('lab_test', 'imaging', 'insurance', 'certificate', 'medical_summary', 'other')),
    CONSTRAINT documents_place_len CHECK (place IS NULL OR char_length(place) BETWEEN 1 AND 120),
    CONSTRAINT documents_note_len CHECK (note IS NULL OR char_length(note) BETWEEN 1 AND 1000),
    CONSTRAINT documents_correction_stamp CHECK (corrected_at IS NOT NULL OR corrected_by_account_id IS NULL)
);

CREATE INDEX idx_documents_child ON documents (child_id, study_date DESC, created_at DESC, id DESC) WHERE child_id IS NOT NULL;
CREATE INDEX idx_documents_person ON documents (account_id, study_date DESC, created_at DESC, id DESC) WHERE child_id IS NULL;

-- Un archivo adjunto a un documento, o en espera (document_id nulo): recien subido y aun sin documento. El objeto vive cifrado
-- en el bucket de la spec 084 (photo_object es su nombre opaco, el mismo nombre de columna para el barrido y el rekey).
CREATE TABLE document_files (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    document_id UUID NULL REFERENCES documents (id) ON DELETE CASCADE,
    account_id UUID NOT NULL REFERENCES accounts (id),
    child_id UUID NULL,
    uploaded_by_account_id UUID NULL REFERENCES accounts (id),
    file_kind TEXT NOT NULL,
    original_name TEXT NOT NULL,
    photo_object TEXT NOT NULL UNIQUE,
    photo_size INTEGER NOT NULL,
    sort_order SMALLINT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    FOREIGN KEY (child_id, account_id) REFERENCES children (id, account_id),
    CONSTRAINT document_files_kind CHECK (file_kind IN ('jpeg', 'png', 'webp', 'pdf')),
    CONSTRAINT document_files_name_len CHECK (char_length(original_name) BETWEEN 1 AND 120),
    CONSTRAINT document_files_size CHECK (photo_size BETWEEN 1 AND 10485760),
    CONSTRAINT document_files_pending_order CHECK ((document_id IS NULL) = (sort_order IS NULL)),
    CONSTRAINT document_files_order_unique UNIQUE (document_id, sort_order)
);

CREATE INDEX idx_document_files_pending ON document_files (uploaded_by_account_id, created_at) WHERE document_id IS NULL;

-- Las ligas https de un documento, cifradas con age (la misma llave de las fotos): la direccion nunca esta en claro en la base.
CREATE TABLE document_links (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    document_id UUID NOT NULL REFERENCES documents (id) ON DELETE CASCADE,
    url_sealed BYTEA NOT NULL,
    name TEXT NULL,
    sort_order SMALLINT NOT NULL,
    CONSTRAINT document_links_name_len CHECK (name IS NULL OR char_length(name) BETWEEN 1 AND 80),
    CONSTRAINT document_links_order_unique UNIQUE (document_id, sort_order)
);
