package documents_test

import (
	"context"
	"net/http"
	"os"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/internal/access"
	"github.com/Ulisesgtz/medic-track/backend/internal/account"
	"github.com/Ulisesgtz/medic-track/backend/internal/documents"
	"github.com/Ulisesgtz/medic-track/backend/internal/photos"
)

func closedPool(t *testing.T) *pgxpool.Pool {
	t.Helper()
	testPool(t)
	pool, err := pgxpool.New(context.Background(), os.Getenv("DATABASE_URL"))
	require.NoError(t, err)
	pool.Close()
	return pool
}

func TestAClosedDatabaseFailsEveryOperationWithoutPanicking(t *testing.T) {
	pool := closedPool(t)
	ph, _ := newPhotos(t, testPool(t))
	repo := documents.NewRepository(pool).WithPhotos(ph)
	svc := documents.NewService(repo)
	ctx := context.Background()
	subject := documents.ChildSubject(uuid.New())
	actor := documents.Actor{AccountID: uuid.New(), Full: true}

	_, err := repo.Paid(ctx, subject)
	require.Error(t, err)
	_, err = repo.CountPending(ctx, actor.AccountID)
	require.Error(t, err)
	_, err = repo.List(ctx, subject)
	require.Error(t, err)
	_, err = repo.Get(ctx, subject, uuid.New())
	require.Error(t, err)
	_, err = repo.FileRef(ctx, subject, uuid.New(), uuid.New())
	require.Error(t, err)
	require.Error(t, repo.DeleteUpload(ctx, subject, actor.AccountID, uuid.New()))
	_, err = repo.ExpirePending(ctx, time.Now())
	require.Error(t, err)
	_, err = repo.AddUpload(ctx, subject, actor.AccountID, photos.Ref{Object: "p/x", Size: 1, Type: "pdf"}, "a.pdf")
	require.Error(t, err)
	_, err = svc.Create(ctx, subject, actor, documents.Input{Title: "x", Type: documents.TypeOther, StudyDate: today(), Links: []documents.LinkInput{{URL: "https://x.example/a"}}})
	require.Error(t, err)
	_, err = svc.Upload(ctx, subject, actor, documents.UploadInput{Kind: "pdf", Name: "a.pdf", Data: pdfBytes})
	require.Error(t, err)
	_, err = svc.List(ctx, subject, actor)
	require.Error(t, err)
	_, err = svc.Update(ctx, subject, actor, uuid.New(), documents.Input{Title: "x", Type: documents.TypeOther, StudyDate: today(),
		Links: []documents.LinkInput{{URL: "https://x.example/a"}}})
	require.Error(t, err)
	require.Error(t, svc.Delete(ctx, subject, actor, uuid.New()))
}

func TestTheHandlerAnswers500WithAFixedMessageWhenTheDatabaseFails(t *testing.T) {
	a := newAPI(t, account.PlanPaid, access.Full)
	pool := closedPool(t)
	a = apiOver(t, documents.NewService(documents.NewRepository(pool)), a.e.fam.accountID)
	rec := a.do("GET", "/children/"+uuid.NewString()+"/documents", nil)
	require.Equal(t, http.StatusInternalServerError, rec.Code)
	require.Equal(t, "Could not list the documents", decode(t, rec)["message"])
}

func TestALinkThatDoesNotOpenIsUnavailableNotAnInternalError(t *testing.T) {
	e := newEnv(t, account.PlanPaid)
	d, err := e.create(t, documents.Input{Title: "Liga", Type: documents.TypeOther, StudyDate: today(), Links: []documents.LinkInput{{URL: "https://x.example/a"}}})
	require.NoError(t, err)

	otherKey, _ := newPhotos(t, e.pool)
	wrong := documents.NewService(documents.NewRepository(e.pool).WithPhotos(otherKey))
	_, err = wrong.Get(context.Background(), e.subject(), e.actor(), d.ID)
	require.ErrorIs(t, err, photos.ErrStorageUnavailable, "a link sealed with another key does not open")

	none := documents.NewService(documents.NewRepository(e.pool))
	_, err = none.Get(context.Background(), e.subject(), e.actor(), d.ID)
	require.ErrorIs(t, err, photos.ErrStorageUnavailable, "without the bucket and the key there is no way to open it")
}

func TestTheServiceUsesItsClock(t *testing.T) {
	e := newEnv(t, account.PlanPaid)
	e.svc.SetNow(func() time.Time { return time.Date(2026, 1, 1, 12, 0, 0, 0, time.UTC) })
	_, err := e.create(t, documents.Input{Title: "Mañana", Type: documents.TypeOther, StudyDate: "2026-01-03", Links: []documents.LinkInput{{URL: "https://x.example/a"}}})
	var verrs documents.ValidationErrors
	require.ErrorAs(t, err, &verrs)
	require.Equal(t, documents.CodeFuture, verrs[0].Message)
}

func TestTheHandlerAnswers500ForEveryRouteWhenTheDatabaseFails(t *testing.T) {
	ph, _ := newPhotos(t, testPool(t))
	svc := documents.NewService(documents.NewRepository(closedPool(t)).WithPhotos(ph))
	fam := uuid.New()
	a := apiOver(t, svc, fam)
	base := "/children/" + uuid.NewString()
	body := map[string]any{"title": "x", "type": "other", "studyDate": today(), "links": []map[string]any{{"url": "https://x.example/a"}}}
	require.Equal(t, http.StatusInternalServerError, a.do("GET", base+"/documents/"+uuid.NewString(), nil).Code)
	require.Equal(t, http.StatusInternalServerError, a.do("POST", base+"/documents", body).Code)
	require.Equal(t, http.StatusInternalServerError, a.do("POST", base+"/document-uploads", upload("pdf", "a.pdf", pdfBytes)).Code)
	require.Equal(t, http.StatusInternalServerError, a.do("PUT", base+"/documents/"+uuid.NewString(), body).Code)
	require.Equal(t, http.StatusInternalServerError, a.do("DELETE", base+"/documents/"+uuid.NewString(), nil).Code)
}
