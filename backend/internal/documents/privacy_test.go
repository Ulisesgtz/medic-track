package documents_test

import (
	"context"
	"net/http"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/internal/access"
	"github.com/Ulisesgtz/medic-track/backend/internal/account"
	"github.com/Ulisesgtz/medic-track/backend/internal/errorlog"
)

// safeRecorder is a recorder that the Responder's background goroutines can write to while the test waits for them.
type safeRecorder struct {
	mu      sync.Mutex
	entries []errorlog.Entry
}

func (c *safeRecorder) Create(_ context.Context, e *errorlog.Entry) error {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.entries = append(c.entries, *e)
	return nil
}

func (c *safeRecorder) snapshot() []errorlog.Entry {
	c.mu.Lock()
	defer c.mu.Unlock()
	return append([]errorlog.Entry(nil), c.entries...)
}

// waitFor waits for the Responder's detached writes: it returns once n entries arrived (or after 3 s).
func (c *safeRecorder) waitFor(n int) []errorlog.Entry {
	deadline := time.Now().Add(3 * time.Second)
	for len(c.snapshot()) < n && time.Now().Before(deadline) {
		time.Sleep(20 * time.Millisecond)
	}
	return c.snapshot()
}

// specs/103 D9 / SC-006: whatever fails (400, 404, 409, 422, 503), nothing the family wrote — a title, a note, a place, a link or
// the name of a file — reaches error_logs, and no address of the requests carries it (they only ever name ids). The 403 of the
// access middleware is in internal/server's documents_router_test.go.
func TestErrorLogsNeverCarryWhatTheFamilyWrote(t *testing.T) {
	const (
		secretTitle = "TITULO-RECONOCIBLE-4417"
		secretNote  = "NOTA-RECONOCIBLE-4417"
		secretPlace = "LUGAR-RECONOCIBLE-4417"
		secretLink  = "enlace-reconocible-4417"
		secretFile  = "ARCHIVO-RECONOCIBLE-4417.pdf"
	)
	secrets := []string{secretTitle, secretNote, secretPlace, secretLink, secretFile, "4417"}
	log := &safeRecorder{}
	a := newAPIWithLog(t, account.PlanPaid, access.Full, log)
	free := newAPIWithLog(t, account.PlanFree, access.Full, log)

	var statuses []int
	var addresses []string
	call := func(api api, method, path string, body any) *http.Response {
		addresses = append(addresses, path)
		rec := api.do(method, path, body)
		statuses = append(statuses, rec.Code)
		return rec.Result()
	}
	expect := func(want int, res *http.Response) {
		t.Helper()
		require.Equal(t, want, res.StatusCode)
	}
	fields := func(extra map[string]any) map[string]any {
		body := map[string]any{"title": secretTitle, "type": "lab_test", "studyDate": today(), "place": secretPlace, "note": secretNote}
		for k, v := range extra {
			body[k] = v
		}
		return body
	}
	link := map[string]any{"url": "https://" + secretLink + ".example/a", "name": secretTitle}

	// A document that exists (its own save is a 201, never logged).
	up := decode(t, a.do("POST", a.base()+"/document-uploads", upload("pdf", secretFile, pdfBytes)))
	doc := decode(t, a.do("POST", a.base()+"/documents", fields(map[string]any{"uploads": []string{up["uploadId"].(string)}, "links": []map[string]any{link}})))
	docPath := a.base() + "/documents/" + doc["id"].(string)

	// 400: a bad type, a link that is not https (the secret inside), a file that says PDF and is HTML, a body that is not JSON.
	expect(400, call(a, "POST", a.base()+"/documents", fields(map[string]any{"type": "nope", "links": []map[string]any{{"url": "javascript:" + secretLink}}})))
	expect(400, call(a, "POST", a.base()+"/document-uploads", upload("pdf", secretFile, []byte("<html>"+secretNote+"</html>"))))
	expect(400, call(a, "POST", a.base()+"/documents", "{"+secretTitle))
	// 404: a document and a file that do not exist, an edit of a document that does not exist.
	expect(404, call(a, "GET", a.base()+"/documents/00000000-0000-4000-8000-000000000000", nil))
	expect(404, call(a, "PUT", a.base()+"/documents/00000000-0000-4000-8000-000000000000", editBody(doc, secretTitle, 1)))
	// 409: an edit with an old version.
	expect(200, call(a, "PUT", docPath, editBody(doc, secretTitle+"-2", 1)))
	expect(409, call(a, "PUT", docPath, editBody(doc, secretTitle+"-3", 1)))
	// 422: past the limit of links, and the free plan.
	var links []map[string]any
	for i := 0; i < 6; i++ {
		links = append(links, map[string]any{"url": "https://" + secretLink + ".example/" + string(rune('a'+i)), "name": secretTitle})
	}
	expect(422, call(a, "POST", a.base()+"/documents", fields(map[string]any{"links": links})))
	expect(422, call(free, "POST", free.base()+"/document-uploads", upload("pdf", secretFile, pdfBytes)))
	// 503: the bucket does not answer.
	a.e.store.SetDown(true)
	expect(503, call(a, "POST", a.base()+"/document-uploads", upload("pdf", secretFile, pdfBytes)))
	a.e.store.SetDown(false)

	failed := 0
	for _, s := range statuses {
		if s >= 400 {
			failed++
		}
	}
	require.Equal(t, 9, failed, "400 x3, 404 x2, 409, 422 x2, 503")
	entries := log.waitFor(failed)
	require.GreaterOrEqual(t, len(entries), failed, "every error was recorded")
	for _, e := range entries {
		for _, secret := range secrets {
			require.NotContains(t, e.Message, secret)
			require.NotContains(t, e.Endpoint, secret)
			require.NotContains(t, e.File, secret)
		}
	}
	for _, path := range addresses {
		for _, secret := range secrets {
			require.False(t, strings.Contains(path, secret), "no address carries what the family wrote: "+path)
		}
	}
}
