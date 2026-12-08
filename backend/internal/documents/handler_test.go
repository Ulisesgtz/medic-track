package documents_test

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/internal/access"
	"github.com/Ulisesgtz/medic-track/backend/internal/account"
	"github.com/Ulisesgtz/medic-track/backend/internal/documents"
	"github.com/Ulisesgtz/medic-track/backend/internal/errorlog"
	"github.com/Ulisesgtz/medic-track/backend/internal/httpx"
)

type recorder struct{ entries []errorlog.Entry }

func (c *recorder) Create(_ context.Context, e *errorlog.Entry) error {
	c.entries = append(c.entries, *e)
	return nil
}

// api is the handler of one family behind a router with the session's access injected as the real middleware would.
type api struct {
	e      env
	router http.Handler
}

func newAPI(t *testing.T, plan account.Plan, level access.Level) api {
	t.Helper()
	return newAPIWithLog(t, plan, level, &recorder{})
}

// newAPIWithLog is newAPI with the recorder that error_logs would be written through.
func newAPIWithLog(t *testing.T, plan account.Plan, level access.Level, log httpx.Recorder) api {
	t.Helper()
	e := newEnv(t, plan)
	h := documents.NewHandler(e.svc, httpx.NewResponder(log))
	r := chi.NewRouter()
	r.Use(func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
			next.ServeHTTP(w, req.WithContext(access.WithAccess(req.Context(), access.Access{Level: level, ActorAccountID: e.fam.accountID})))
		})
	})
	r.Get("/children/{childId}/documents", h.List)
	r.Post("/children/{childId}/documents", h.Create)
	r.Get("/children/{childId}/documents/{documentId}", h.Get)
	r.Get("/children/{childId}/documents/{documentId}/files/{fileId}", h.File)
	r.Post("/children/{childId}/document-uploads", h.Upload)
	r.Delete("/children/{childId}/document-uploads/{uploadId}", h.DeleteUpload)
	r.Put("/children/{childId}/documents/{documentId}", h.Update)
	r.Delete("/children/{childId}/documents/{documentId}", h.Delete)
	r.Get("/accounts/{accountId}/documents", h.List)
	r.Post("/accounts/{accountId}/documents", h.Create)
	r.Get("/accounts/{accountId}/documents/{documentId}", h.Get)
	r.Put("/accounts/{accountId}/documents/{documentId}", h.Update)
	r.Delete("/accounts/{accountId}/documents/{documentId}", h.Delete)
	r.Post("/accounts/{accountId}/document-uploads", h.Upload)
	return api{e: e, router: r}
}

func (a api) do(method, path string, body any) *httptest.ResponseRecorder {
	var buf bytes.Buffer
	if body != nil {
		_ = json.NewEncoder(&buf).Encode(body)
	}
	req := httptest.NewRequest(method, path, &buf)
	rec := httptest.NewRecorder()
	a.router.ServeHTTP(rec, req)
	return rec
}

func (a api) base() string { return "/children/" + a.e.fam.childID.String() }

func upload(kind, name string, data []byte) map[string]any {
	return map[string]any{"kind": kind, "name": name, "dataBase64": base64.StdEncoding.EncodeToString(data)}
}

func decode(t *testing.T, rec *httptest.ResponseRecorder) map[string]any {
	t.Helper()
	var out map[string]any
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &out), rec.Body.String())
	return out
}

func TestHandler_UploadCreateListGetAndOpenTheSameBytes(t *testing.T) {
	a := newAPI(t, account.PlanPaid, access.Full)

	rec := a.do("POST", a.base()+"/document-uploads", upload("pdf", "biometria.pdf", pdfBytes))
	require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
	up := decode(t, rec)
	require.Equal(t, "pdf", up["kind"])
	require.Equal(t, float64(len(pdfBytes)), up["size"])

	rec = a.do("POST", a.base()+"/documents", map[string]any{
		"title": "Biometría", "type": "lab_test", "studyDate": today(), "place": "Lab", "note": "ayunas",
		"uploads": []string{up["uploadId"].(string)},
		"links":   []map[string]any{{"url": "https://imagenes.hospital.example/visor", "name": "Visor"}},
	})
	require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
	doc := decode(t, rec)
	require.Equal(t, "imagenes.hospital.example", doc["links"].([]any)[0].(map[string]any)["host"])
	fileID := doc["files"].([]any)[0].(map[string]any)["id"].(string)

	rec = a.do("GET", a.base()+"/documents", nil)
	require.Equal(t, http.StatusOK, rec.Code)
	list := decode(t, rec)
	require.Len(t, list["documents"], 1)
	require.Equal(t, true, list["canWrite"])
	require.Equal(t, true, list["planAllowsAdd"])

	rec = a.do("GET", a.base()+"/documents/"+doc["id"].(string), nil)
	require.Equal(t, http.StatusOK, rec.Code)

	rec = a.do("GET", a.base()+"/documents/"+doc["id"].(string)+"/files/"+fileID, nil)
	require.Equal(t, http.StatusOK, rec.Code)
	require.Equal(t, pdfBytes, rec.Body.Bytes())
	h := rec.Header()
	require.Equal(t, "application/pdf", h.Get("Content-Type"))
	require.Equal(t, `attachment; filename="documento.pdf"`, h.Get("Content-Disposition"))
	require.Equal(t, "nosniff", h.Get("X-Content-Type-Options"))
	require.Equal(t, "sandbox; default-src 'none'", h.Get("Content-Security-Policy"))
	require.Equal(t, "no-store", h.Get("Cache-Control"))
	require.NotContains(t, h.Get("Content-Disposition"), "biometria", "the family's file name never travels in a header")
}

func TestHandler_AJpegIsSentAsAJpegAttachment(t *testing.T) {
	a := newAPI(t, account.PlanPaid, access.Full)
	up := decode(t, a.do("POST", a.base()+"/document-uploads", upload("photo", "../etc/foto.jpg", jpegBytes())))
	require.Equal(t, "..etcfoto.jpg", up["name"], "slashes are dropped from the name")
	doc := decode(t, a.do("POST", a.base()+"/documents", map[string]any{"title": "Foto", "type": "imaging", "studyDate": today(), "uploads": []string{up["uploadId"].(string)}}))
	fileID := doc["files"].([]any)[0].(map[string]any)["id"].(string)
	rec := a.do("GET", a.base()+"/documents/"+doc["id"].(string)+"/files/"+fileID, nil)
	require.Equal(t, "image/jpeg", rec.Header().Get("Content-Type"))
	require.Equal(t, `attachment; filename="documento.jpg"`, rec.Header().Get("Content-Disposition"))
}

func TestHandler_UploadRefusals(t *testing.T) {
	a := newAPI(t, account.PlanPaid, access.Full)

	t.Run("a .pdf that is HTML", func(t *testing.T) {
		rec := a.do("POST", a.base()+"/document-uploads", upload("pdf", "trampa.pdf", []byte("<html><script>alert(1)</script></html>")))
		require.Equal(t, http.StatusBadRequest, rec.Code)
		body := decode(t, rec)
		require.Equal(t, "validation_error", body["error"])
		detail := body["details"].([]any)[0].(map[string]any)
		require.Equal(t, "file", detail["field"])
		require.Equal(t, "not_allowed", detail["message"])
	})
	t.Run("a pdf just over 10 MiB", func(t *testing.T) {
		big := append([]byte("%PDF-"), bytes.Repeat([]byte("a"), 10*1024*1024+1024)...)
		rec := a.do("POST", a.base()+"/document-uploads", upload("pdf", "grande.pdf", big))
		require.Equal(t, http.StatusBadRequest, rec.Code)
		require.Equal(t, "too_large", decode(t, rec)["details"].([]any)[0].(map[string]any)["message"])
	})
	t.Run("an empty file", func(t *testing.T) {
		rec := a.do("POST", a.base()+"/document-uploads", upload("pdf", "vacio.pdf", nil))
		require.Equal(t, "required", decode(t, rec)["details"].([]any)[0].(map[string]any)["message"])
	})
	t.Run("not base64", func(t *testing.T) {
		rec := a.do("POST", a.base()+"/document-uploads", map[string]any{"kind": "pdf", "name": "x", "dataBase64": "!!!"})
		require.Equal(t, http.StatusBadRequest, rec.Code)
	})
	t.Run("a body over 14 MiB", func(t *testing.T) {
		huge := bytes.Repeat([]byte("a"), 15<<20)
		rec := a.do("POST", a.base()+"/document-uploads", map[string]any{"kind": "pdf", "name": "x", "dataBase64": string(huge)})
		require.Equal(t, http.StatusRequestEntityTooLarge, rec.Code)
	})
	t.Run("a malformed body", func(t *testing.T) {
		req := httptest.NewRequest("POST", a.base()+"/document-uploads", bytes.NewBufferString("{"))
		rec := httptest.NewRecorder()
		a.router.ServeHTTP(rec, req)
		require.Equal(t, http.StatusBadRequest, rec.Code)
	})
	var n int
	require.NoError(t, a.e.pool.QueryRow(context.Background(), `SELECT count(*) FROM document_files WHERE account_id = $1`, a.e.fam.accountID).Scan(&n))
	require.Zero(t, n, "nothing was recorded")
}

func TestHandler_BucketDownIs503AndLeavesNoRows(t *testing.T) {
	a := newAPI(t, account.PlanPaid, access.Full)
	a.e.store.SetDown(true)
	rec := a.do("POST", a.base()+"/document-uploads", upload("pdf", "a.pdf", pdfBytes))
	require.Equal(t, http.StatusServiceUnavailable, rec.Code)
	require.Equal(t, "photo_storage_unavailable", decode(t, rec)["error"])
	var n int
	require.NoError(t, a.e.pool.QueryRow(context.Background(), `SELECT count(*) FROM document_files WHERE account_id = $1`, a.e.fam.accountID).Scan(&n))
	require.Zero(t, n)
}

func TestHandler_FreePlanIs422WithTheReasonAndWritesNothing(t *testing.T) {
	a := newAPI(t, account.PlanFree, access.Full)
	rec := a.do("POST", a.base()+"/document-uploads", upload("pdf", "a.pdf", pdfBytes))
	require.Equal(t, http.StatusUnprocessableEntity, rec.Code)
	body := decode(t, rec)
	require.Equal(t, "freemium_consultation_limit_exceeded", body["error"])
	require.Equal(t, "documents", body["reason"])

	rec = a.do("POST", a.base()+"/documents", map[string]any{"title": "x", "type": "other", "studyDate": today(), "links": []map[string]any{{"url": "https://x.example/a"}}})
	require.Equal(t, http.StatusUnprocessableEntity, rec.Code)
	require.Equal(t, "documents", decode(t, rec)["reason"])

	rec = a.do("GET", a.base()+"/documents", nil)
	require.Equal(t, http.StatusOK, rec.Code, "the list is every plan's")
	require.Equal(t, false, decode(t, rec)["planAllowsAdd"])
}

func TestHandler_CreateValidationAndLinks(t *testing.T) {
	a := newAPI(t, account.PlanPaid, access.Full)
	rec := a.do("POST", a.base()+"/documents", map[string]any{"title": " ", "type": "nope", "studyDate": "", "links": []map[string]any{{"url": "javascript:alert(1)"}}})
	require.Equal(t, http.StatusBadRequest, rec.Code)
	fields := map[string]string{}
	for _, d := range decode(t, rec)["details"].([]any) {
		m := d.(map[string]any)
		fields[m["field"].(string)] = m["message"].(string)
	}
	require.Equal(t, "required", fields["title"])
	require.Equal(t, "invalid", fields["type"])
	require.Equal(t, "required", fields["studyDate"])
	require.Equal(t, "invalid", fields["link"])

	rec = a.do("POST", a.base()+"/documents", map[string]any{"title": "Sin nada", "type": "other", "studyDate": today()})
	require.Equal(t, "attachments", decode(t, rec)["details"].([]any)[0].(map[string]any)["field"])
}

func TestHandler_CapsAre422(t *testing.T) {
	a := newAPI(t, account.PlanPaid, access.Full)
	var links []map[string]any
	for i := 0; i < documents.MaxLinks+1; i++ {
		links = append(links, map[string]any{"url": "https://x.example/" + uuid.NewString()})
	}
	rec := a.do("POST", a.base()+"/documents", map[string]any{"title": "x", "type": "other", "studyDate": today(), "links": links})
	require.Equal(t, http.StatusUnprocessableEntity, rec.Code)
	require.Equal(t, "link_limit_exceeded", decode(t, rec)["error"])
}

func TestHandler_NotFoundAndMalformedIDs(t *testing.T) {
	a := newAPI(t, account.PlanPaid, access.Full)
	for _, path := range []string{
		"/children/nope/documents", "/accounts/nope/documents",
		a.base() + "/documents/nope", a.base() + "/documents/" + uuid.NewString(),
		a.base() + "/documents/" + uuid.NewString() + "/files/nope", a.base() + "/documents/" + uuid.NewString() + "/files/" + uuid.NewString(),
	} {
		require.Equal(t, http.StatusNotFound, a.do("GET", path, nil).Code, path)
	}
	require.Equal(t, http.StatusNotFound, a.do("DELETE", a.base()+"/document-uploads/nope", nil).Code)
	require.Equal(t, http.StatusNotFound, a.do("DELETE", a.base()+"/document-uploads/"+uuid.NewString(), nil).Code)
}

func TestHandler_DeleteUploadFreesTheRoom(t *testing.T) {
	a := newAPI(t, account.PlanPaid, access.Full)
	up := decode(t, a.do("POST", a.base()+"/document-uploads", upload("photo", "a.jpg", jpegBytes())))
	rec := a.do("DELETE", a.base()+"/document-uploads/"+up["uploadId"].(string), nil)
	require.Equal(t, http.StatusNoContent, rec.Code)
	n, err := a.e.repo.CountPending(context.Background(), a.e.fam.accountID)
	require.NoError(t, err)
	require.Zero(t, n)
}

func TestHandler_ThePersonRouteReadsItsOwnList(t *testing.T) {
	a := newAPI(t, account.PlanPaid, access.Full)
	rec := a.do("GET", "/accounts/"+a.e.fam.accountID.String()+"/documents", nil)
	require.Equal(t, http.StatusOK, rec.Code)
	require.Empty(t, decode(t, rec)["documents"])
}

func TestHandler_AnUnknownSubjectIs404AndNoSessionIs500(t *testing.T) {
	a := newAPI(t, account.PlanPaid, access.Full)
	require.Equal(t, http.StatusNotFound, a.do("GET", "/children/"+uuid.NewString()+"/documents", nil).Code)

	h := documents.NewHandler(a.e.svc, httpx.NewResponder(&recorder{}))
	r := chi.NewRouter()
	r.Get("/children/{childId}/documents", h.List)
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, httptest.NewRequest("GET", a.base()+"/documents", nil))
	require.Equal(t, http.StatusInternalServerError, rec.Code, "no session reached the handler")
}

// apiOver is a router over a given service (a closed database, for instance), with the session of one account.
func apiOver(t *testing.T, svc *documents.Service, actor uuid.UUID) api {
	t.Helper()
	h := documents.NewHandler(svc, httpx.NewResponder(&recorder{}))
	r := chi.NewRouter()
	r.Use(func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
			next.ServeHTTP(w, req.WithContext(access.WithAccess(req.Context(), access.Access{Level: access.Full, ActorAccountID: actor})))
		})
	})
	r.Get("/children/{childId}/documents", h.List)
	r.Get("/children/{childId}/documents/{documentId}", h.Get)
	r.Post("/children/{childId}/documents", h.Create)
	r.Post("/children/{childId}/document-uploads", h.Upload)
	r.Put("/children/{childId}/documents/{documentId}", h.Update)
	r.Delete("/children/{childId}/documents/{documentId}", h.Delete)
	return api{router: r}
}
