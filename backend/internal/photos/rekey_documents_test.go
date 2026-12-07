package photos_test

import (
	"context"
	"testing"

	"filippo.io/age"
	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/internal/photos"
)

// addDocument inserts a document of the world's child with one file and one link, both sealed with svc.
func (w *moveWorld) addDocument(t *testing.T, svc *photos.Service, link string) (file string, linkID uuid.UUID) {
	t.Helper()
	ctx := context.Background()
	ref, err := svc.SaveFile(ctx, jpeg(9), "jpeg")
	require.NoError(t, err)
	var doc uuid.UUID
	require.NoError(t, w.pool.QueryRow(ctx, `INSERT INTO documents (account_id, child_id, title, doc_type, study_date, created_by_account_id)
		VALUES ($1, $2, 'Estudio', 'lab_test', CURRENT_DATE, $1) RETURNING id`, w.f.accountID, w.f.childID).Scan(&doc))
	t.Cleanup(func() {
		_, _ = w.pool.Exec(context.Background(), `DELETE FROM document_links WHERE document_id = $1`, doc)
		_, _ = w.pool.Exec(context.Background(), `DELETE FROM document_files WHERE document_id = $1`, doc)
		_, _ = w.pool.Exec(context.Background(), `DELETE FROM documents WHERE id = $1`, doc)
		_, _ = w.pool.Exec(context.Background(), `DELETE FROM photo_object_deletions WHERE object_key = $1`, ref.Object)
	})
	_, err = w.pool.Exec(ctx, `INSERT INTO document_files (document_id, account_id, child_id, uploaded_by_account_id, file_kind, original_name, photo_object, photo_size, sort_order)
		VALUES ($1, $2, $3, $2, 'jpeg', 'foto.jpg', $4, $5, 0)`, doc, w.f.accountID, w.f.childID, ref.Object, ref.Size)
	require.NoError(t, err)
	sealed, err := svc.SealText(link)
	require.NoError(t, err)
	require.NoError(t, w.pool.QueryRow(ctx, `INSERT INTO document_links (document_id, url_sealed, sort_order) VALUES ($1, $2, 0) RETURNING id`, doc, sealed).Scan(&linkID))
	return ref.Object, linkID
}

// specs/103 T042: the rotation of the key also covers a document's files (in the bucket) and its links (sealed in the database).
func TestRekeyer_AlsoRekeysDocumentFilesAndLinks(t *testing.T) {
	w := newMoveWorld(t)
	ctx := context.Background()
	old, fresh := newKey(t), newKey(t)
	oldSvc := photos.NewService(w.store, w.pool, []*age.X25519Identity{old})
	object, linkID := w.addDocument(t, oldSvc, "https://imagenes.hospital.example/x")
	_, err := (&photos.Mover{Pool: w.pool, Svc: oldSvc, Account: w.f.accountID}).Migrate(ctx, 10)
	require.NoError(t, err)

	rotated := photos.NewService(w.store, w.pool, []*age.X25519Identity{fresh, old})
	rk := &photos.Rekeyer{Pool: w.pool, Svc: rotated, Account: w.f.accountID}
	onlyNew := photos.NewService(w.store, w.pool, []*age.X25519Identity{fresh})
	sealedNow := func() []byte {
		var b []byte
		require.NoError(t, w.pool.QueryRow(ctx, `SELECT url_sealed FROM document_links WHERE id = $1`, linkID).Scan(&b))
		return b
	}
	before := sealedNow()

	dry, err := rk.Run(ctx, false)
	require.NoError(t, err)
	require.Equal(t, photos.RekeyReport{Table: "document_files", Total: 1, Rekeyed: 1}, dry[3])
	require.Equal(t, photos.RekeyReport{Table: "document_links", Total: 1, Rekeyed: 1}, dry[4])
	require.Equal(t, before, sealedNow(), "without applying nothing changes")

	done, err := rk.Run(ctx, true)
	require.NoError(t, err)
	require.Equal(t, photos.RekeyReport{Table: "document_files", Total: 1, Rekeyed: 1}, done[3])
	require.Equal(t, photos.RekeyReport{Table: "document_links", Total: 1, Rekeyed: 1}, done[4])

	plain, err := onlyNew.Load(ctx, photos.Ref{Object: object, Size: len(jpeg(9)), Type: "jpeg"})
	require.NoError(t, err, "the old key can be retired")
	require.Equal(t, jpeg(9), plain)
	link, err := onlyNew.OpenText(sealedNow())
	require.NoError(t, err)
	require.Equal(t, "https://imagenes.hospital.example/x", link)

	again, err := rk.Run(ctx, true)
	require.NoError(t, err)
	require.Equal(t, photos.RekeyReport{Table: "document_files", Total: 1, Current: 1}, again[3])
	require.Equal(t, photos.RekeyReport{Table: "document_links", Total: 1, Current: 1}, again[4], "running it again does nothing")
}

func TestRekeyer_ALinkNoIdentityOpensIsFailedNotTouched(t *testing.T) {
	w := newMoveWorld(t)
	ctx := context.Background()
	oldSvc := photos.NewService(w.store, w.pool, []*age.X25519Identity{newKey(t)})
	_, linkID := w.addDocument(t, oldSvc, "https://imagenes.hospital.example/x")
	var before []byte
	require.NoError(t, w.pool.QueryRow(ctx, `SELECT url_sealed FROM document_links WHERE id = $1`, linkID).Scan(&before))

	stranger := photos.NewService(w.store, w.pool, []*age.X25519Identity{newKey(t)})
	reps, err := (&photos.Rekeyer{Pool: w.pool, Svc: stranger, Account: w.f.accountID}).Run(ctx, true)
	require.NoError(t, err)
	require.Equal(t, photos.RekeyReport{Table: "document_links", Total: 1, Failed: 1}, reps[4])
	var after []byte
	require.NoError(t, w.pool.QueryRow(ctx, `SELECT url_sealed FROM document_links WHERE id = $1`, linkID).Scan(&after))
	require.Equal(t, before, after)
}
