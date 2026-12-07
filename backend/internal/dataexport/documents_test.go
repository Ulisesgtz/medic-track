package dataexport

import (
	"bytes"
	"context"
	"testing"

	"filippo.io/age"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/internal/objectstore"
	"github.com/Ulisesgtz/medic-track/backend/internal/photos"
)

var pdfBytes = []byte("%PDF-1.7\n%âãÏÓ\n1 0 obj<<>>endobj\n%%EOF")

type docSeed struct {
	ChildDoc, OwnDoc, PDFFile, PhotoFile, PendingFile uuid.UUID
	Link                                             string
}

// seedDocuments adds specs/103 rows to a seeded family: a child's document with a PDF, a photo and a sealed link, one of the
// owner's own, one file still waiting and one document of the other account.
func seedDocuments(t *testing.T, pool *pgxpool.Pool, f family, svc *photos.Service) docSeed {
	t.Helper()
	ctx := context.Background()
	s := docSeed{ChildDoc: uuid.New(), OwnDoc: uuid.New(), PDFFile: uuid.New(), PhotoFile: uuid.New(), PendingFile: uuid.New(),
		Link: "https://imagenes.hospital.example/visor?id=7"}
	exec := func(sql string, args ...any) {
		t.Helper()
		_, err := pool.Exec(ctx, sql, args...)
		require.NoError(t, err, sql)
	}
	save := func(data []byte, kind string) photos.Ref {
		ref, err := svc.SaveFile(ctx, data, kind)
		require.NoError(t, err)
		return ref
	}
	pdf, img, pending := save(pdfBytes, "pdf"), save(jpegBytes, "jpeg"), save(jpegBytes, "jpeg")
	exec(`INSERT INTO documents (id, account_id, child_id, title, doc_type, study_date, place, note, created_by_account_id, corrected_by_account_id, corrected_at, version)
		VALUES ($1, $2, $3, '=Biometría', 'lab_test', '2026-10-05', 'Lab Ángeles', 'ayuno', $2, $4, now(), 2),
		       ($5, $2, NULL, 'Mi póliza', 'insurance', '2026-09-01', NULL, NULL, $2, NULL, NULL, 1),
		       (gen_random_uuid(), $6, $7, 'Ajeno', 'other', '2026-01-01', NULL, NULL, $6, NULL, NULL, 1)`,
		s.ChildDoc, f.Owner, f.Child, f.Tutor, s.OwnDoc, f.Other, f.OtherChild)
	exec(`INSERT INTO document_files (id, document_id, account_id, child_id, uploaded_by_account_id, file_kind, original_name, photo_object, photo_size, sort_order)
		VALUES ($1, $2, $3, $4, $3, 'pdf', 'biometria.pdf', $5, $6, 0), ($7, $2, $3, $4, $3, 'jpeg', 'foto.jpg', $8, $9, 1),
		       ($10, NULL, $3, $4, $3, 'jpeg', 'espera.jpg', $11, $9, NULL)`,
		s.PDFFile, s.ChildDoc, f.Owner, f.Child, pdf.Object, pdf.Size, s.PhotoFile, img.Object, img.Size, s.PendingFile, pending.Object)
	sealed, err := svc.SealText(s.Link)
	require.NoError(t, err)
	exec(`INSERT INTO document_links (document_id, url_sealed, name, sort_order) VALUES ($1, $2, 'Visor', 0)`, s.ChildDoc, sealed)
	t.Cleanup(func() {
		for _, sql := range []string{
			`DELETE FROM document_links WHERE document_id IN (SELECT id FROM documents WHERE account_id = ANY($1))`,
			`DELETE FROM document_files WHERE account_id = ANY($1)`,
			`DELETE FROM documents WHERE account_id = ANY($1)`,
		} {
			_, err := pool.Exec(context.Background(), sql, []uuid.UUID{f.Owner, f.Tutor, f.Other})
			require.NoError(t, err)
		}
	})
	return s
}

func newPhotoService(t *testing.T, pool *pgxpool.Pool) *photos.Service {
	t.Helper()
	key, err := age.GenerateX25519Identity()
	require.NoError(t, err)
	return photos.NewService(objectstore.NewMemoryStore(), pool, []*age.X25519Identity{key})
}

// specs/103 R13: the documents go in the download with their files under documentos/ and the link in the clear.
func TestExport_DocumentsWithTheirFilesAndLinks(t *testing.T) {
	pool := testPool(t)
	ctx := context.Background()
	f := seedFamily(t, pool)
	svc := newPhotoService(t, pool)
	s := seedDocuments(t, pool, f, svc)

	scope := Own(f.Owner)
	scope.OpenText = svc.OpenText
	e, err := Collect(ctx, pool, scope, exportNow)
	require.NoError(t, err)

	docs := table(t, e, "documentos")
	require.Len(t, docs.Rows, 2, "the child's and her own, never the other account's")
	require.Equal(t, "=Biometría", *column(t, docs, 1, "titulo"))
	require.Equal(t, "hijo", *column(t, docs, 1, "de"))
	require.Equal(t, "Análisis de laboratorio", *column(t, docs, 1, "tipo"))
	require.Equal(t, "Beto", *column(t, docs, 1, "corregido_por"))
	require.Equal(t, "titular", *column(t, docs, 0, "de"))

	files := table(t, e, "documentos_archivos")
	require.Len(t, files.Rows, 2, "the file still waiting is not a document's")
	require.Equal(t, "documentos/"+s.PDFFile.String()+".pdf", *column(t, files, 0, "archivo"))
	require.Equal(t, "documentos/"+s.PhotoFile.String()+".jpg", *column(t, files, 1, "archivo"))

	links := table(t, e, "documentos_ligas")
	require.Len(t, links.Rows, 1)
	require.Equal(t, s.Link, *column(t, links, 0, "liga"))
	require.Equal(t, "Visor", *column(t, links, 0, "nombre"))

	require.Contains(t, e.Photos, Photo{Kind: "documentos", ID: s.PDFFile, Ext: "pdf"})
	require.Contains(t, e.Photos, Photo{Kind: "documentos", ID: s.PhotoFile, Ext: "jpg"})
	require.Len(t, e.Photos, 5, "3 of the seed + 2 document files")

	var buf bytes.Buffer
	h := NewHandler(nil, pool, nil).WithPhotos(svc)
	require.NoError(t, Write(ctx, &buf, e, h.photo(f.Owner)))
	zipped := unzip(t, buf.Bytes())
	require.Equal(t, pdfBytes, zipped["documentos/"+s.PDFFile.String()+".pdf"])
	require.Equal(t, jpegBytes, zipped["documentos/"+s.PhotoFile.String()+".jpg"])
	require.Contains(t, string(zipped["documentos_ligas.csv"]), s.Link)
	require.Contains(t, string(zipped["documentos.csv"]), "'=Biometría", "formulas are neutralized in the CSV")
	require.Contains(t, string(zipped["datos.json"]), "\"=Biometría\"", "the JSON keeps the text as written")
}

func TestExport_FamilyChildrenIncludesTheChildsDocumentsNotTheOwners(t *testing.T) {
	pool := testPool(t)
	f := seedFamily(t, pool)
	svc := newPhotoService(t, pool)
	s := seedDocuments(t, pool, f, svc)

	scope := FamilyChildren(f.Owner)
	scope.OpenText = svc.OpenText
	e, err := Collect(context.Background(), pool, scope, exportNow)
	require.NoError(t, err)
	docs := table(t, e, "documentos")
	require.Len(t, docs.Rows, 1)
	require.Equal(t, s.ChildDoc.String(), *column(t, docs, 0, "id"))
	require.Len(t, table(t, e, "documentos_ligas").Rows, 1)
}

func TestExport_ALinkThatCannotBeOpenedStopsTheExport(t *testing.T) {
	pool := testPool(t)
	f := seedFamily(t, pool)
	svc := newPhotoService(t, pool)
	seedDocuments(t, pool, f, svc)

	_, err := Collect(context.Background(), pool, Own(f.Owner), exportNow) // no opener
	require.Error(t, err)
	other := newPhotoService(t, pool)
	scope := Own(f.Owner)
	scope.OpenText = other.OpenText // another key
	_, err = Collect(context.Background(), pool, scope, exportNow)
	require.Error(t, err)
	require.NotContains(t, err.Error(), "imagenes.hospital")
}

func TestHandlerPhoto_ReadsADocumentFileOfTheScopesAccountOnly(t *testing.T) {
	pool := testPool(t)
	ctx := context.Background()
	f := seedFamily(t, pool)
	svc := newPhotoService(t, pool)
	s := seedDocuments(t, pool, f, svc)
	h := NewHandler(nil, pool, nil).WithPhotos(svc)

	b, err := h.photo(f.Owner)(ctx, Photo{Kind: "documentos", ID: s.PDFFile, Ext: "pdf"})
	require.NoError(t, err)
	require.Equal(t, pdfBytes, b)
	_, err = h.photo(f.Other)(ctx, Photo{Kind: "documentos", ID: s.PDFFile, Ext: "pdf"})
	require.ErrorIs(t, err, ErrPhotoGone)
}

func TestExtension_RecognizesAPDF(t *testing.T) {
	require.Equal(t, "pdf", Extension([]byte("%PDF-1.4\n")))
	require.Equal(t, "pdf", extensionOfType("pdf"))
	require.Equal(t, "documentos/"+uuid.Nil.String()+".pdf", Photo{Kind: "documentos", ID: uuid.Nil, Ext: "pdf"}.Path())
}
