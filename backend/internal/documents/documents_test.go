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

func (e env) create(t *testing.T, in documents.Input) (*documents.Document, error) {
	t.Helper()
	return e.svc.Create(context.Background(), e.subject(), e.actor(), in)
}

func (e env) basic(t *testing.T, title string) *documents.Document {
	t.Helper()
	up := e.upload(t, documents.IntentPDF, pdfBytes, "x.pdf")
	d, err := e.create(t, documents.Input{Title: title, Type: documents.TypeLabTest, StudyDate: today(), Uploads: []string{up.ID.String()}})
	require.NoError(t, err)
	return d
}

func TestCreate_SavesTheDocumentWithItsFilesAndLinksInOrder(t *testing.T) {
	e := newEnv(t, account.PlanPaid)
	pdf := e.upload(t, documents.IntentPDF, pdfBytes, "biometria.pdf")
	photo := e.upload(t, documents.IntentPhoto, jpegBytes(), "foto.jpg")

	d, err := e.create(t, documents.Input{
		Title: "  Biometría hemática ", Type: documents.TypeLabTest, StudyDate: "2026-10-03", Place: "Laboratorio Central", Note: "en ayunas",
		Uploads: []string{photo.ID.String(), pdf.ID.String()},
		Links:   []documents.LinkInput{{URL: "https://Imagenes.Hospital.example/visor?id=abc", Name: "Visor del hospital"}, {URL: "https://otro.example/x"}},
	})
	require.NoError(t, err)
	require.Equal(t, "Biometría hemática", d.Title)
	require.Equal(t, "2026-10-03", d.StudyDate)
	require.Equal(t, 1, d.Version)
	require.Equal(t, "Ana", *d.CreatedBy)
	require.Nil(t, d.Corrected)
	require.True(t, d.CanWrite)
	require.True(t, d.PlanAllowsAdd)
	require.Len(t, d.Files, 2)
	require.Equal(t, photo.ID, d.Files[0].ID, "the order the parent sent")
	require.Equal(t, "foto.jpg", d.Files[0].Name)
	require.Equal(t, documents.KindPDF, d.Files[1].Kind)
	require.Len(t, d.Links, 2)
	require.Equal(t, "https://Imagenes.Hospital.example/visor?id=abc", d.Links[0].URL, "what the parent wrote")
	require.Equal(t, "imagenes.hospital.example", d.Links[0].Host, "the real domain, lower-case")
	require.Equal(t, "Visor del hospital", *d.Links[0].Name)
	require.Nil(t, d.Links[1].Name)
}

func TestCreate_TheLinkNeverSitsInTheClearInTheDatabase(t *testing.T) {
	e := newEnv(t, account.PlanPaid)
	d, err := e.create(t, documents.Input{Title: "Liga", Type: documents.TypeOther, StudyDate: today(),
		Links: []documents.LinkInput{{URL: "https://imagenes.hospital.example/visor?id=SECRET123", Name: "Visor"}}})
	require.NoError(t, err)

	var raw []byte
	require.NoError(t, e.pool.QueryRow(context.Background(), `SELECT url_sealed FROM document_links WHERE document_id = $1`, d.ID).Scan(&raw))
	require.NotContains(t, string(raw), "SECRET123")
	require.NotContains(t, string(raw), "hospital")
	var inText string
	require.NoError(t, e.pool.QueryRow(context.Background(), `SELECT d::text FROM documents d WHERE id = $1`, d.ID).Scan(&inText))
	require.NotContains(t, inText, "SECRET123")

	got, err := e.svc.Get(context.Background(), e.subject(), e.actor(), d.ID)
	require.NoError(t, err)
	require.Equal(t, "https://imagenes.hospital.example/visor?id=SECRET123", got.Links[0].URL)
}

func TestCreate_NeedsAtLeastAFileOrALink(t *testing.T) {
	e := newEnv(t, account.PlanPaid)
	_, err := e.create(t, documents.Input{Title: "Nada", Type: documents.TypeOther, StudyDate: today()})
	var verrs documents.ValidationErrors
	require.ErrorAs(t, err, &verrs)
	require.Equal(t, "attachments", verrs[0].Field)
	require.Equal(t, documents.CodeRequired, verrs[0].Message)
}

func TestCreate_FreePlanIsRefusedAndNothingIsWritten(t *testing.T) {
	e := newEnv(t, account.PlanFree)
	_, err := e.create(t, documents.Input{Title: "Gratis", Type: documents.TypeOther, StudyDate: today(),
		Links: []documents.LinkInput{{URL: "https://x.example/a"}}})
	require.ErrorIs(t, err, documents.ErrPlanRequired)
	var n int
	require.NoError(t, e.pool.QueryRow(context.Background(), `SELECT count(*) FROM documents WHERE account_id = $1`, e.fam.accountID).Scan(&n))
	require.Zero(t, n)
}

func TestCreate_DateBeforeBirthAndFutureAreRefused(t *testing.T) {
	e := newEnv(t, account.PlanPaid)
	_, err := e.create(t, documents.Input{Title: "Viejo", Type: documents.TypeOther, StudyDate: e.fam.birth.AddDate(0, 0, -1).Format("2006-01-02"),
		Links: []documents.LinkInput{{URL: "https://x.example/a"}}})
	var verrs documents.ValidationErrors
	require.ErrorAs(t, err, &verrs)
	require.Equal(t, documents.CodeBeforeBirth, verrs[0].Message)

	_, err = e.create(t, documents.Input{Title: "Futuro", Type: documents.TypeOther, StudyDate: time.Now().AddDate(0, 0, 3).Format("2006-01-02"),
		Links: []documents.LinkInput{{URL: "https://x.example/a"}}})
	require.ErrorAs(t, err, &verrs)
	require.Equal(t, documents.CodeFuture, verrs[0].Message)
}

func TestCreate_AnUploadMustBeTheWritersOfThisSubjectAndFresh(t *testing.T) {
	e := newEnv(t, account.PlanPaid)
	up := e.upload(t, documents.IntentPDF, pdfBytes, "a.pdf")
	in := documents.Input{Title: "Uno", Type: documents.TypeOther, StudyDate: today(), Uploads: []string{up.ID.String()}}

	t.Run("not a uuid", func(t *testing.T) {
		_, err := e.create(t, documents.Input{Title: "Uno", Type: documents.TypeOther, StudyDate: today(), Uploads: []string{"nope"}})
		var verrs documents.ValidationErrors
		require.ErrorAs(t, err, &verrs)
		require.Equal(t, "upload", verrs[0].Field)
	})
	t.Run("another person's upload", func(t *testing.T) {
		other := documents.Actor{AccountID: newFamily(t, e.pool, account.PlanPaid).accountID, Full: true}
		_, err := e.svc.Create(context.Background(), e.subject(), other, in)
		var verrs documents.ValidationErrors
		require.ErrorAs(t, err, &verrs)
		require.Equal(t, "upload", verrs[0].Field)
	})
	t.Run("an unknown upload", func(t *testing.T) {
		_, err := e.create(t, documents.Input{Title: "Uno", Type: documents.TypeOther, StudyDate: today(), Uploads: []string{uuid.NewString()}})
		require.Error(t, err)
	})
	t.Run("expired", func(t *testing.T) {
		old := e.upload(t, documents.IntentPDF, pdfBytes, "old.pdf")
		_, err := e.pool.Exec(context.Background(), `UPDATE document_files SET created_at = now() - interval '25 hours' WHERE id = $1`, old.ID)
		require.NoError(t, err)
		_, err = e.create(t, documents.Input{Title: "Uno", Type: documents.TypeOther, StudyDate: today(), Uploads: []string{old.ID.String()}})
		require.Error(t, err)
	})
	t.Run("another subject's", func(t *testing.T) {
		otherFam := newFamily(t, e.pool, account.PlanPaid)
		_, err := e.svc.Create(context.Background(), documents.ChildSubject(otherFam.childID), e.actor(), in)
		require.Error(t, err)
	})
	t.Run("twice the same one", func(t *testing.T) {
		_, err := e.create(t, documents.Input{Title: "Dos", Type: documents.TypeOther, StudyDate: today(), Uploads: []string{up.ID.String(), up.ID.String()}})
		require.Error(t, err)
	})
	t.Run("it attaches once and then is not waiting", func(t *testing.T) {
		_, err := e.create(t, in)
		require.NoError(t, err)
		_, err = e.create(t, in)
		require.Error(t, err, "already attached")
	})
}

func TestCreate_TheCapsOfTheDocument(t *testing.T) {
	e := newEnv(t, account.PlanPaid)
	var many []string
	for i := 0; i < documents.MaxFiles+1; i++ {
		many = append(many, e.upload(t, documents.IntentPhoto, jpegBytes(), "f.jpg").ID.String())
		if i%documents.MaxPending == documents.MaxPending-1 {
			break
		}
	}
	_, err := e.create(t, documents.Input{Title: "Muchos", Type: documents.TypeOther, StudyDate: today(), Uploads: many})
	require.ErrorIs(t, err, documents.ErrLimitFiles)

	var links []documents.LinkInput
	for i := 0; i < documents.MaxLinks+1; i++ {
		links = append(links, documents.LinkInput{URL: "https://x.example/" + uuid.NewString()})
	}
	_, err = e.create(t, documents.Input{Title: "Ligas", Type: documents.TypeOther, StudyDate: today(), Links: links})
	require.ErrorIs(t, err, documents.ErrLimitLinks)
}

func TestCreate_StopsAt300PerSubject(t *testing.T) {
	e := newEnv(t, account.PlanPaid)
	_, err := e.pool.Exec(context.Background(), `
		INSERT INTO documents (account_id, child_id, title, doc_type, study_date)
		SELECT $1, $2, 'D' || g, 'other', CURRENT_DATE FROM generate_series(1, $3) g`, e.fam.accountID, e.fam.childID, documents.MaxPerSubject)
	require.NoError(t, err)
	_, err = e.create(t, documents.Input{Title: "Uno más", Type: documents.TypeOther, StudyDate: today(), Links: []documents.LinkInput{{URL: "https://x.example/a"}}})
	require.ErrorIs(t, err, documents.ErrLimitDocuments)
}

func TestCreate_WithoutTheBucketIsUnavailable(t *testing.T) {
	pool := testPool(t)
	fam := newFamily(t, pool, account.PlanPaid)
	svc := documents.NewService(documents.NewRepository(pool))
	_, err := svc.Create(context.Background(), documents.ChildSubject(fam.childID), documents.Actor{AccountID: fam.accountID, Full: true},
		documents.Input{Title: "x", Type: documents.TypeOther, StudyDate: today(), Links: []documents.LinkInput{{URL: "https://x.example/a"}}})
	require.ErrorIs(t, err, photos.ErrStorageUnavailable)
	list, err := svc.List(context.Background(), documents.ChildSubject(fam.childID), documents.Actor{AccountID: fam.accountID})
	require.NoError(t, err, "an empty list is answered without the bucket")
	require.Empty(t, list.Documents)
}

func TestList_NewestStudyFirstWithCountsAndNoBucket(t *testing.T) {
	e := newEnv(t, account.PlanPaid)
	up := e.upload(t, documents.IntentPDF, pdfBytes, "a.pdf")
	older, err := e.create(t, documents.Input{Title: "Antiguo", Type: documents.TypeLabTest, StudyDate: "2026-01-10", Uploads: []string{up.ID.String()},
		Links: []documents.LinkInput{{URL: "https://x.example/a"}}})
	require.NoError(t, err)
	newer, err := e.create(t, documents.Input{Title: "Reciente", Type: documents.TypeImaging, StudyDate: "2026-03-10", Place: "Hospital",
		Links: []documents.LinkInput{{URL: "https://x.example/b"}}})
	require.NoError(t, err)

	e.store.SetDown(true)
	list, err := e.svc.List(context.Background(), e.subject(), e.actor())
	require.NoError(t, err, "the list reads no bucket")
	require.Len(t, list.Documents, 2)
	require.Equal(t, newer.ID, list.Documents[0].ID)
	require.Equal(t, 0, list.Documents[0].FileCount)
	require.Equal(t, 1, list.Documents[0].LinkCount)
	require.Equal(t, "Hospital", *list.Documents[0].Place)
	require.Equal(t, older.ID, list.Documents[1].ID)
	require.Equal(t, 1, list.Documents[1].FileCount)
	require.True(t, list.CanWrite)
	require.True(t, list.PlanAllowsAdd)
}

func TestGet_AnotherSubjectsDocumentIsNotFound(t *testing.T) {
	e := newEnv(t, account.PlanPaid)
	d := e.basic(t, "Mío")
	other := newFamily(t, e.pool, account.PlanPaid)
	_, err := e.svc.Get(context.Background(), documents.ChildSubject(other.childID), e.actor(), d.ID)
	require.ErrorIs(t, err, documents.ErrNotFound)
	_, err = e.svc.Get(context.Background(), documents.PersonSubject(e.fam.accountID), e.actor(), d.ID)
	require.ErrorIs(t, err, documents.ErrNotFound, "a child's document never shows in the person's own")
	_, err = e.svc.Get(context.Background(), e.subject(), e.actor(), uuid.New())
	require.ErrorIs(t, err, documents.ErrNotFound)
}

func TestOpenFile_GivesBackTheSameBytes(t *testing.T) {
	e := newEnv(t, account.PlanPaid)
	d := e.basic(t, "Archivo")
	got, err := e.svc.OpenFile(context.Background(), e.subject(), d.ID, d.Files[0].ID)
	require.NoError(t, err)
	require.Equal(t, pdfBytes, got.Data)
	require.Equal(t, documents.KindPDF, got.Kind)

	_, err = e.svc.OpenFile(context.Background(), e.subject(), d.ID, uuid.New())
	require.ErrorIs(t, err, documents.ErrNotFound)
	other := newFamily(t, e.pool, account.PlanPaid)
	_, err = e.svc.OpenFile(context.Background(), documents.ChildSubject(other.childID), d.ID, d.Files[0].ID)
	require.ErrorIs(t, err, documents.ErrNotFound)

	e.store.SetDown(true)
	_, err = e.svc.OpenFile(context.Background(), e.subject(), d.ID, d.Files[0].ID)
	require.ErrorIs(t, err, photos.ErrStorageUnavailable)
}

func TestPersonSubject_KeepsItsDocumentsApartFromTheChildren(t *testing.T) {
	e := newEnv(t, account.PlanPaid)
	person := documents.PersonSubject(e.fam.accountID)
	d, err := e.svc.Create(context.Background(), person, e.actor(), documents.Input{Title: "Mío", Type: documents.TypeOther, StudyDate: today(),
		Links: []documents.LinkInput{{URL: "https://x.example/a"}}})
	require.NoError(t, err)
	mine, err := e.svc.List(context.Background(), person, e.actor())
	require.NoError(t, err)
	require.Len(t, mine.Documents, 1)
	kids, err := e.svc.List(context.Background(), e.subject(), e.actor())
	require.NoError(t, err)
	require.Empty(t, kids.Documents)
	_, err = e.svc.Get(context.Background(), e.subject(), e.actor(), d.ID)
	require.ErrorIs(t, err, documents.ErrNotFound)

	_, err = e.svc.Create(context.Background(), documents.PersonSubject(uuid.New()), e.actor(), documents.Input{Title: "x", Type: documents.TypeOther,
		StudyDate: today(), Links: []documents.LinkInput{{URL: "https://x.example/a"}}})
	require.ErrorIs(t, err, documents.ErrSubjectNotFound)
}
