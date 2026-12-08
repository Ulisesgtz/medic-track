package documents_test

import (
	"bytes"
	"context"
	"fmt"
	"os"
	"testing"
	"time"

	"filippo.io/age"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/internal/account"
	"github.com/Ulisesgtz/medic-track/backend/internal/documents"
	"github.com/Ulisesgtz/medic-track/backend/internal/objectstore"
	"github.com/Ulisesgtz/medic-track/backend/internal/photos"
)

func testPool(t *testing.T) *pgxpool.Pool {
	t.Helper()
	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		t.Skip("DATABASE_URL not set; skipping test that requires a live database")
	}
	pool, err := pgxpool.New(context.Background(), dsn)
	require.NoError(t, err)
	t.Cleanup(pool.Close)
	return pool
}

type family struct {
	accountID, childID uuid.UUID
	birth              time.Time
}

// newFamily is an owner account (Ana) with one child (Mateo) born two years ago.
func newFamily(t *testing.T, pool *pgxpool.Pool, plan account.Plan) family {
	t.Helper()
	suffix := fmt.Sprintf("%d.%s", time.Now().UnixNano(), uuid.NewString()[:6])
	birth := time.Now().UTC().AddDate(-2, 0, 0)
	h, w := 85.0, 12.0
	acc := &account.Account{
		FirstName: "Ana", LastName: "Prueba", Email: "documents." + suffix + "@example.com", Plan: plan,
		Children: []account.Child{{FirstName: "Mateo", LastName: "Prueba", BirthDate: birth, Height: &h, Weight: &w}},
	}
	require.NoError(t, account.NewRepository(pool).Create(context.Background(), acc))
	return family{accountID: acc.ID, childID: acc.Children[0].ID, birth: birth}
}

// newPhotos is the photo service over a memory bucket, with a key of its own.
func newPhotos(t *testing.T, pool *pgxpool.Pool) (*photos.Service, *objectstore.MemoryStore) {
	t.Helper()
	id, err := age.GenerateX25519Identity()
	require.NoError(t, err)
	store := objectstore.NewMemoryStore()
	return photos.NewService(store, pool, []*age.X25519Identity{id}), store
}

var pdfBytes = append([]byte("%PDF-1.7\n"), bytes.Repeat([]byte("x"), 200)...)

func jpegBytes() []byte {
	return append([]byte{0xFF, 0xD8, 0xFF, 0xE0}, bytes.Repeat([]byte("j"), 100)...)
}

type env struct {
	pool  *pgxpool.Pool
	store *objectstore.MemoryStore
	repo  *documents.Repository
	svc   *documents.Service
	fam   family
}

func newEnv(t *testing.T, plan account.Plan) env {
	t.Helper()
	pool := testPool(t)
	ph, store := newPhotos(t, pool)
	repo := documents.NewRepository(pool).WithPhotos(ph)
	return env{pool: pool, store: store, repo: repo, svc: documents.NewService(repo), fam: newFamily(t, pool, plan)}
}

func (e env) subject() documents.Subject { return documents.ChildSubject(e.fam.childID) }

func (e env) actor() documents.Actor { return documents.Actor{AccountID: e.fam.accountID, Full: true} }

// upload puts a file in the waiting zone through the service and returns its id.
func (e env) upload(t *testing.T, intent string, data []byte, name string) documents.Upload {
	t.Helper()
	u, err := e.svc.Upload(context.Background(), e.subject(), e.actor(), documents.UploadInput{Kind: intent, Name: name, Data: data})
	require.NoError(t, err)
	return u
}

// today is the calendar day the validator sees (Mexico City), so the tests do not fail between 00:00 and 05:59 UTC.
func today() string { return time.Now().In(documents.MexicoCity).Format("2006-01-02") }
