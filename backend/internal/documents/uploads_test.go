package documents_test

import (
	"context"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/internal/account"
	"github.com/Ulisesgtz/medic-track/backend/internal/documents"
	"github.com/Ulisesgtz/medic-track/backend/internal/photos"
)

func TestUpload_SavesAnEncryptedFileInTheWaitingZone(t *testing.T) {
	e := newEnv(t, account.PlanPaid)
	u := e.upload(t, documents.IntentPDF, pdfBytes, "biometria.pdf")
	require.Equal(t, documents.KindPDF, u.Kind)
	require.Equal(t, len(pdfBytes), u.Size)
	require.Equal(t, "biometria.pdf", u.Name)

	var object string
	var docID *uuid.UUID
	require.NoError(t, e.pool.QueryRow(context.Background(), `SELECT photo_object, document_id FROM document_files WHERE id = $1`, u.ID).Scan(&object, &docID))
	require.Nil(t, docID, "it waits without a document")
	require.Regexp(t, `^p/[0-9a-f-]{36}$`, object)
	stored, ok := e.store.Bytes(object)
	require.True(t, ok)
	require.NotContains(t, string(stored), "%PDF-", "the bucket holds only the sealed file")
}

func TestUpload_RefusesWhatIsNotAnAcceptedFile(t *testing.T) {
	e := newEnv(t, account.PlanPaid)
	_, err := e.svc.Upload(context.Background(), e.subject(), e.actor(), documents.UploadInput{Kind: "pdf", Name: "x.pdf", Data: []byte("<html>")})
	var verrs documents.ValidationErrors
	require.ErrorAs(t, err, &verrs)
	require.Equal(t, "file", verrs[0].Field)
	require.Equal(t, documents.CodeNotAllowed, verrs[0].Message)
	list, _ := e.store.List(context.Background(), "")
	require.Empty(t, list, "nothing reached the bucket")
}

func TestUpload_NeedsThePaidPlanAndLeavesNothing(t *testing.T) {
	e := newEnv(t, account.PlanFree)
	_, err := e.svc.Upload(context.Background(), e.subject(), e.actor(), documents.UploadInput{Kind: "photo", Name: "a.jpg", Data: jpegBytes()})
	require.ErrorIs(t, err, documents.ErrPlanRequired)
	list, _ := e.store.List(context.Background(), "")
	require.Empty(t, list)
}

func TestUpload_StorageDownIsUnavailableAndWritesNoRow(t *testing.T) {
	e := newEnv(t, account.PlanPaid)
	e.store.SetDown(true)
	_, err := e.svc.Upload(context.Background(), e.subject(), e.actor(), documents.UploadInput{Kind: "photo", Name: "a.jpg", Data: jpegBytes()})
	require.ErrorIs(t, err, photos.ErrStorageUnavailable)
	var n int
	require.NoError(t, e.pool.QueryRow(context.Background(), `SELECT count(*) FROM document_files WHERE account_id = $1`, e.fam.accountID).Scan(&n))
	require.Zero(t, n)
}

func TestUpload_WithoutStorageIsUnavailable(t *testing.T) {
	pool := testPool(t)
	fam := newFamily(t, pool, account.PlanPaid)
	svc := documents.NewService(documents.NewRepository(pool))
	_, err := svc.Upload(context.Background(), documents.ChildSubject(fam.childID), documents.Actor{AccountID: fam.accountID, Full: true},
		documents.UploadInput{Kind: "photo", Name: "a.jpg", Data: jpegBytes()})
	require.ErrorIs(t, err, photos.ErrStorageUnavailable)
}

func TestUpload_StopsAtTwentyWaiting(t *testing.T) {
	e := newEnv(t, account.PlanPaid)
	for i := 0; i < documents.MaxPending; i++ {
		e.upload(t, documents.IntentPhoto, jpegBytes(), "f.jpg")
	}
	_, err := e.svc.Upload(context.Background(), e.subject(), e.actor(), documents.UploadInput{Kind: "photo", Name: "f.jpg", Data: jpegBytes()})
	require.ErrorIs(t, err, documents.ErrLimitPending)
	list, _ := e.store.List(context.Background(), "")
	require.Len(t, list, documents.MaxPending, "the 21st was discarded or never uploaded: it is queued for deletion")
}

func TestDeleteUpload_OnlyTheUploaderWhileItWaits(t *testing.T) {
	e := newEnv(t, account.PlanPaid)
	u := e.upload(t, documents.IntentPhoto, jpegBytes(), "a.jpg")
	other := documents.Actor{AccountID: newFamily(t, e.pool, account.PlanPaid).accountID, Full: true}

	require.ErrorIs(t, e.svc.DeleteUpload(context.Background(), e.subject(), other, u.ID), documents.ErrNotFound)
	require.ErrorIs(t, e.svc.DeleteUpload(context.Background(), e.subject(), e.actor(), uuid.New()), documents.ErrNotFound)

	var object string
	require.NoError(t, e.pool.QueryRow(context.Background(), `SELECT photo_object FROM document_files WHERE id = $1`, u.ID).Scan(&object))
	require.NoError(t, e.svc.DeleteUpload(context.Background(), e.subject(), e.actor(), u.ID))
	var left int
	require.NoError(t, e.pool.QueryRow(context.Background(), `SELECT count(*) FROM document_files WHERE id = $1`, u.ID).Scan(&left))
	require.Zero(t, left)
	var queued bool
	require.NoError(t, e.pool.QueryRow(context.Background(), `SELECT EXISTS (SELECT 1 FROM photo_object_deletions WHERE object_key = $1)`, object).Scan(&queued))
	require.True(t, queued)
	require.ErrorIs(t, e.svc.DeleteUpload(context.Background(), e.subject(), e.actor(), u.ID), documents.ErrNotFound, "twice is the same answer")
}

func TestExpirePending_DropsWhatWaitedMoreThanADayAndQueuesItsObject(t *testing.T) {
	e := newEnv(t, account.PlanPaid)
	old := e.upload(t, documents.IntentPhoto, jpegBytes(), "old.jpg")
	fresh := e.upload(t, documents.IntentPhoto, jpegBytes(), "fresh.jpg")
	var object string
	require.NoError(t, e.pool.QueryRow(context.Background(), `UPDATE document_files SET created_at = now() - interval '25 hours' WHERE id = $1 RETURNING photo_object`, old.ID).Scan(&object))

	n, err := e.repo.ExpirePending(context.Background(), time.Now())
	require.NoError(t, err)
	require.GreaterOrEqual(t, n, 1)

	var left int
	require.NoError(t, e.pool.QueryRow(context.Background(), `SELECT count(*) FROM document_files WHERE id = ANY($1)`, []uuid.UUID{old.ID, fresh.ID}).Scan(&left))
	require.Equal(t, 1, left, "only the fresh one stays")
	var queued bool
	require.NoError(t, e.pool.QueryRow(context.Background(), `SELECT EXISTS (SELECT 1 FROM photo_object_deletions WHERE object_key = $1)`, object).Scan(&queued))
	require.True(t, queued)
}
