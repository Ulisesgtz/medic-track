package documents_test

import (
	"context"
	"testing"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/internal/account"
	"github.com/Ulisesgtz/medic-track/backend/internal/documents"
)

// full is a document with two files and two links, and the input that keeps all of it as it is.
func (e env) full(t *testing.T) (*documents.Document, documents.Input) {
	t.Helper()
	a := e.upload(t, documents.IntentPDF, pdfBytes, "a.pdf")
	b := e.upload(t, documents.IntentPhoto, jpegBytes(), "b.jpg")
	d, err := e.create(t, documents.Input{
		Title: "Estudio", Type: documents.TypeLabTest, StudyDate: today(), Place: "Lab", Note: "nota",
		Uploads: []string{a.ID.String(), b.ID.String()},
		Links:   []documents.LinkInput{{URL: "https://uno.example/x", Name: "Uno"}, {URL: "https://dos.example/y"}},
	})
	require.NoError(t, err)
	return d, same(d)
}

// same is the edit that changes nothing: the document as it is.
func same(d *documents.Document) documents.Input {
	in := documents.Input{Title: d.Title, Type: d.Type, StudyDate: d.StudyDate, ExpectedVersion: d.Version}
	if d.Place != nil {
		in.Place = *d.Place
	}
	if d.Note != nil {
		in.Note = *d.Note
	}
	for _, f := range d.Files {
		in.Files = append(in.Files, documents.FileInput{ID: f.ID.String()})
	}
	for _, l := range d.Links {
		li := documents.LinkInput{ID: l.ID.String(), URL: l.URL}
		if l.Name != nil {
			li.Name = *l.Name
		}
		in.Links = append(in.Links, li)
	}
	return in
}

func (e env) update(t *testing.T, id uuid.UUID, in documents.Input) (*documents.Document, error) {
	t.Helper()
	return e.svc.Update(context.Background(), e.subject(), e.actor(), id, in)
}

func (e env) queued(t *testing.T, object string) bool {
	t.Helper()
	var q bool
	require.NoError(t, e.pool.QueryRow(context.Background(), `SELECT EXISTS (SELECT 1 FROM photo_object_deletions WHERE object_key = $1)`, object).Scan(&q))
	return q
}

func (e env) objectOf(t *testing.T, fileID uuid.UUID) string {
	t.Helper()
	var o string
	require.NoError(t, e.pool.QueryRow(context.Background(), `SELECT photo_object FROM document_files WHERE id = $1`, fileID).Scan(&o))
	return o
}

func TestUpdate_SavingTheSameThingLeavesNoMarkAndNoNewVersion(t *testing.T) {
	e := newEnv(t, account.PlanPaid)
	d, in := e.full(t)
	got, err := e.update(t, d.ID, in)
	require.NoError(t, err)
	require.Equal(t, 1, got.Version)
	require.Nil(t, got.Corrected)
	require.Equal(t, d.Files[0].ID, got.Files[0].ID)
}

func TestUpdate_ChangingTextStampsWhoAndWhenAndRaisesTheVersion(t *testing.T) {
	e := newEnv(t, account.PlanPaid)
	d, in := e.full(t)
	in.Title, in.Place, in.Note = "Otro título", "", "nueva"
	got, err := e.update(t, d.ID, in)
	require.NoError(t, err)
	require.Equal(t, 2, got.Version)
	require.Equal(t, "Otro título", got.Title)
	require.Nil(t, got.Place)
	require.Equal(t, "nueva", *got.Note)
	require.NotNil(t, got.Corrected)
	require.Equal(t, "Ana", *got.Corrected.By)
	require.Len(t, got.Files, 2)
	require.Len(t, got.Links, 2)
}

func TestUpdate_AnotherVersionIsAConflictAndWritesNothing(t *testing.T) {
	e := newEnv(t, account.PlanPaid)
	d, in := e.full(t)
	in.Title = "Primero"
	_, err := e.update(t, d.ID, in)
	require.NoError(t, err)

	in.Title = "Segundo" // still expects version 1
	_, err = e.update(t, d.ID, in)
	var conflict *documents.ConflictError
	require.ErrorAs(t, err, &conflict)
	require.Equal(t, 2, conflict.CurrentVersion)
	got, err := e.svc.Get(context.Background(), e.subject(), e.actor(), d.ID)
	require.NoError(t, err)
	require.Equal(t, "Primero", got.Title)
}

func TestUpdate_ReordersFilesAndLinksWithoutBreakingTheUniqueOrder(t *testing.T) {
	e := newEnv(t, account.PlanPaid)
	d, in := e.full(t)
	in.Files = []documents.FileInput{in.Files[1], in.Files[0]}
	in.Links = []documents.LinkInput{in.Links[1], in.Links[0]}
	got, err := e.update(t, d.ID, in)
	require.NoError(t, err)
	require.Equal(t, 2, got.Version)
	require.Equal(t, d.Files[1].ID, got.Files[0].ID)
	require.Equal(t, d.Files[0].ID, got.Files[1].ID)
	require.Equal(t, d.Links[1].URL, got.Links[0].URL)
	require.Equal(t, d.Links[0].URL, got.Links[1].URL)
}

func TestUpdate_RemovingAFileQueuesItsObjectAndAddingOneAttachesIt(t *testing.T) {
	e := newEnv(t, account.PlanPaid)
	d, in := e.full(t)
	gone := e.objectOf(t, d.Files[0].ID)
	fresh := e.upload(t, documents.IntentPhoto, jpegBytes(), "c.jpg")
	in.Files = []documents.FileInput{in.Files[1], {UploadID: fresh.ID.String()}}
	got, err := e.update(t, d.ID, in)
	require.NoError(t, err)
	require.Len(t, got.Files, 2)
	require.Equal(t, d.Files[1].ID, got.Files[0].ID)
	require.Equal(t, fresh.ID, got.Files[1].ID)
	require.True(t, e.queued(t, gone))
	require.False(t, e.queued(t, e.objectOf(t, d.Files[1].ID)))
}

func TestUpdate_ChangingARemovedAndANewLink(t *testing.T) {
	e := newEnv(t, account.PlanPaid)
	d, in := e.full(t)
	in.Links = []documents.LinkInput{{ID: in.Links[0].ID, URL: "https://cambiada.example/z", Name: "Nueva"}, {URL: "https://tres.example/"}}
	got, err := e.update(t, d.ID, in)
	require.NoError(t, err)
	require.Equal(t, 2, got.Version)
	require.Len(t, got.Links, 2)
	require.Equal(t, "cambiada.example", got.Links[0].Host)
	require.Equal(t, "Nueva", *got.Links[0].Name)
	require.Equal(t, "tres.example", got.Links[1].Host)
	var raw string
	require.NoError(t, e.pool.QueryRow(context.Background(), `SELECT string_agg(url_sealed::text, '') FROM document_links WHERE document_id = $1`, d.ID).Scan(&raw))
	require.NotContains(t, raw, "cambiada")
}

func TestUpdate_ADocumentCannotEndWithNothingAttached(t *testing.T) {
	e := newEnv(t, account.PlanPaid)
	d, in := e.full(t)
	in.Files, in.Links = nil, nil
	_, err := e.update(t, d.ID, in)
	var verrs documents.ValidationErrors
	require.ErrorAs(t, err, &verrs)
	require.Equal(t, "attachments", verrs[0].Field)
	got, err := e.svc.Get(context.Background(), e.subject(), e.actor(), d.ID)
	require.NoError(t, err)
	require.Len(t, got.Files, 2)
}

func TestUpdate_ForeignIdsAreRefusedAndWriteNothing(t *testing.T) {
	e := newEnv(t, account.PlanPaid)
	d, in := e.full(t)
	other := e.basic(t, "otro")

	bad := in
	bad.Files = append([]documents.FileInput{{ID: other.Files[0].ID.String()}}, in.Files...)
	_, err := e.update(t, d.ID, bad)
	require.Error(t, err)

	bad = in
	bad.Links = []documents.LinkInput{{ID: uuid.NewString(), URL: "https://x.example"}}
	_, err = e.update(t, d.ID, bad)
	require.Error(t, err)

	bad = in
	bad.Files = []documents.FileInput{{UploadID: uuid.NewString()}}
	_, err = e.update(t, d.ID, bad)
	require.Error(t, err)

	bad = in
	bad.Files = []documents.FileInput{{ID: in.Files[0].ID, UploadID: uuid.NewString()}}
	_, err = e.update(t, d.ID, bad)
	require.Error(t, err)

	got, err := e.svc.Get(context.Background(), e.subject(), e.actor(), d.ID)
	require.NoError(t, err)
	require.Equal(t, 1, got.Version)
	require.Len(t, got.Files, 2)
}

func TestUpdate_TheCapsOfTheDocument(t *testing.T) {
	e := newEnv(t, account.PlanPaid)
	d, in := e.full(t)
	for i := 0; i < 4; i++ {
		in.Links = append(in.Links, documents.LinkInput{URL: "https://mas.example/" + uuid.NewString()})
	}
	_, err := e.update(t, d.ID, in)
	require.ErrorIs(t, err, documents.ErrLimitLinks)
}

func TestUpdate_WithoutThePlanAddingNeedsItAndTheRestDoesNot(t *testing.T) {
	e := newEnv(t, account.PlanPaid)
	d, in := e.full(t)
	_, err := e.pool.Exec(context.Background(), `UPDATE accounts SET plan = 'free' WHERE id = $1`, e.fam.accountID)
	require.NoError(t, err)

	add := in
	add.Links = append(append([]documents.LinkInput{}, in.Links...), documents.LinkInput{URL: "https://nueva.example"})
	_, err = e.update(t, d.ID, add)
	require.ErrorIs(t, err, documents.ErrPlanRequired)

	withFile := in
	withFile.Files = append(append([]documents.FileInput{}, in.Files...), documents.FileInput{UploadID: uuid.NewString()})
	_, err = e.update(t, d.ID, withFile)
	require.ErrorIs(t, err, documents.ErrPlanRequired)

	got, err := e.svc.Get(context.Background(), e.subject(), e.actor(), d.ID)
	require.NoError(t, err)
	require.Equal(t, 1, got.Version, "nothing written")

	in.Title = "Sigue editable"
	in.Links = in.Links[:1]
	in.Files = in.Files[:1]
	got, err = e.update(t, d.ID, in)
	require.NoError(t, err)
	require.Equal(t, "Sigue editable", got.Title)
	require.Len(t, got.Files, 1)
	require.False(t, got.PlanAllowsAdd)
}

func TestUpdate_ADateBeforeBirthIsRefused(t *testing.T) {
	e := newEnv(t, account.PlanPaid)
	d, in := e.full(t)
	in.StudyDate = "1990-01-01"
	_, err := e.update(t, d.ID, in)
	var verrs documents.ValidationErrors
	require.ErrorAs(t, err, &verrs)
	require.Equal(t, "studyDate", verrs[0].Field)
}

func TestUpdate_AnotherSubjectsDocumentIsNotFound(t *testing.T) {
	e := newEnv(t, account.PlanPaid)
	d, in := e.full(t)
	stranger := newFamily(t, e.pool, account.PlanPaid)
	_, err := e.svc.Update(context.Background(), documents.ChildSubject(stranger.childID), e.actor(), d.ID, in)
	require.ErrorIs(t, err, documents.ErrNotFound)
	_, err = e.update(t, uuid.New(), in)
	require.ErrorIs(t, err, documents.ErrNotFound)
}

func TestUpdate_InvalidFieldsNeverReachTheDatabase(t *testing.T) {
	e := newEnv(t, account.PlanPaid)
	d, in := e.full(t)
	in.Title = ""
	_, err := e.update(t, d.ID, in)
	var verrs documents.ValidationErrors
	require.ErrorAs(t, err, &verrs)
	in.Title = "x"
	in.Files = []documents.FileInput{{}}
	_, err = e.update(t, d.ID, in)
	require.ErrorAs(t, err, &verrs)
}

func TestUpdate_WithoutTheBucketIsUnavailable(t *testing.T) {
	e := newEnv(t, account.PlanPaid)
	d, in := e.full(t)
	svc := documents.NewService(documents.NewRepository(e.pool))
	_, err := svc.Update(context.Background(), e.subject(), e.actor(), d.ID, in)
	require.Error(t, err)
}

func TestDelete_RemovesEverythingAndQueuesEveryObjectOnAnyPlan(t *testing.T) {
	e := newEnv(t, account.PlanPaid)
	d, _ := e.full(t)
	objects := []string{e.objectOf(t, d.Files[0].ID), e.objectOf(t, d.Files[1].ID)}
	_, err := e.pool.Exec(context.Background(), `UPDATE accounts SET plan = 'free' WHERE id = $1`, e.fam.accountID)
	require.NoError(t, err)

	require.NoError(t, e.svc.Delete(context.Background(), e.subject(), e.actor(), d.ID))
	for _, o := range objects {
		require.True(t, e.queued(t, o))
	}
	var left int
	require.NoError(t, e.pool.QueryRow(context.Background(), `SELECT (SELECT count(*) FROM documents WHERE id = $1) + (SELECT count(*) FROM document_files WHERE document_id = $1) + (SELECT count(*) FROM document_links WHERE document_id = $1)`, d.ID).Scan(&left))
	require.Zero(t, left)
	_, err = e.svc.Get(context.Background(), e.subject(), e.actor(), d.ID)
	require.ErrorIs(t, err, documents.ErrNotFound)
	require.ErrorIs(t, e.svc.Delete(context.Background(), e.subject(), e.actor(), d.ID), documents.ErrNotFound, "twice is the same answer")
}

func TestDelete_AnotherSubjectsDocumentSurvives(t *testing.T) {
	e := newEnv(t, account.PlanPaid)
	d, _ := e.full(t)
	stranger := newFamily(t, e.pool, account.PlanPaid)
	require.ErrorIs(t, e.svc.Delete(context.Background(), documents.ChildSubject(stranger.childID), e.actor(), d.ID), documents.ErrNotFound)
	_, err := e.svc.Get(context.Background(), e.subject(), e.actor(), d.ID)
	require.NoError(t, err)
}

func TestPersonSubject_PlanIsThePersonsOwnAndDeletingNeedsNone(t *testing.T) {
	e := newEnv(t, account.PlanPaid)
	person := documents.PersonSubject(e.fam.accountID)
	ctx := context.Background()
	up, err := e.svc.Upload(ctx, person, e.actor(), documents.UploadInput{Kind: documents.IntentPDF, Name: "mio.pdf", Data: pdfBytes})
	require.NoError(t, err)
	d, err := e.svc.Create(ctx, person, e.actor(), documents.Input{Title: "Mío", Type: documents.TypeOther, StudyDate: today(), Uploads: []string{up.ID.String()}})
	require.NoError(t, err)

	_, err = e.pool.Exec(ctx, `UPDATE accounts SET plan = 'free' WHERE id = $1`, e.fam.accountID)
	require.NoError(t, err)
	_, err = e.svc.Upload(ctx, person, e.actor(), documents.UploadInput{Kind: documents.IntentPDF, Name: "otro.pdf", Data: pdfBytes})
	require.ErrorIs(t, err, documents.ErrPlanRequired)
	_, err = e.svc.Create(ctx, person, e.actor(), documents.Input{Title: "Otro", Type: documents.TypeOther, StudyDate: today(),
		Links: []documents.LinkInput{{URL: "https://x.example"}}})
	require.ErrorIs(t, err, documents.ErrPlanRequired)
	got, err := e.svc.Get(ctx, person, e.actor(), d.ID)
	require.NoError(t, err)
	require.False(t, got.PlanAllowsAdd)
	require.NoError(t, e.svc.Delete(ctx, person, e.actor(), d.ID))
}

func TestUpdate_RefusesUploadsBeforeChangingAnything(t *testing.T) {
	e := newEnv(t, account.PlanPaid)
	d, in := e.full(t)
	extra := e.upload(t, documents.IntentPDF, pdfBytes, "c.pdf")
	in.Title = "Otro título"
	in.Uploads = []string{extra.ID.String()} // create-only: a replacement goes through files: [{uploadId}]
	_, err := e.update(t, d.ID, in)
	var verrs documents.ValidationErrors
	require.ErrorAs(t, err, &verrs)
	require.Equal(t, "uploads", verrs[0].Field)
	require.Equal(t, documents.CodeNotAllowed, verrs[0].Message)

	got, err := e.svc.Get(context.Background(), e.subject(), e.actor(), d.ID)
	require.NoError(t, err)
	require.Equal(t, "Estudio", got.Title, "nothing changed")
	require.Equal(t, d.Version, got.Version)
	require.Len(t, got.Files, 2, "the waiting file was not attached")
}
