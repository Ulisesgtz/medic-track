package documents_test

import (
	"context"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/internal/account"
	"github.com/Ulisesgtz/medic-track/backend/internal/documents"
)

// TestNobodyVisitsALink (specs/103, D5, SC-003): the server that answers at the address of a link is never asked, not when the
// document is saved, nor when it is listed, read, opened or corrected. PediTrack keeps the address; it never goes to it.
func TestNobodyVisitsALink(t *testing.T) {
	var hits atomic.Int64
	site := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		hits.Add(1)
		w.WriteHeader(http.StatusOK)
	}))
	t.Cleanup(site.Close)

	e := newEnv(t, account.PlanPaid)
	up := e.upload(t, documents.IntentPDF, pdfBytes, "a.pdf")
	d, err := e.create(t, documents.Input{Title: "Visor", Type: documents.TypeImaging, StudyDate: today(), Uploads: []string{up.ID.String()},
		Links: []documents.LinkInput{{URL: site.URL + "/visor?id=abc", Name: "Visor del hospital"}}})
	require.NoError(t, err)
	require.Equal(t, "127.0.0.1", d.Links[0].Host)

	_, err = e.svc.List(context.Background(), e.subject(), e.actor())
	require.NoError(t, err)
	_, err = e.svc.Get(context.Background(), e.subject(), e.actor(), d.ID)
	require.NoError(t, err)
	_, err = e.svc.OpenFile(context.Background(), e.subject(), d.ID, d.Files[0].ID)
	require.NoError(t, err)

	require.Zero(t, hits.Load(), "nobody asked the site of the link")
}
