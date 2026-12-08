package documents_test

import (
	"net/http"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/internal/access"
	"github.com/Ulisesgtz/medic-track/backend/internal/account"
)

// saved creates a document with one PDF through the routes and returns its detail.
func (a api) saved(t *testing.T, base string) map[string]any {
	t.Helper()
	rec := a.do("POST", base+"/document-uploads", upload("pdf", "a.pdf", pdfBytes))
	require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
	up := decode(t, rec)
	rec = a.do("POST", base+"/documents", map[string]any{
		"title": "Estudio", "type": "lab_test", "studyDate": today(), "uploads": []string{up["uploadId"].(string)},
		"links": []map[string]any{{"url": "https://uno.example/x", "name": "Uno"}},
	})
	require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
	return decode(t, rec)
}

func editBody(doc map[string]any, title string, version int) map[string]any {
	file := doc["files"].([]any)[0].(map[string]any)
	link := doc["links"].([]any)[0].(map[string]any)
	return map[string]any{
		"title": title, "type": "lab_test", "studyDate": doc["studyDate"], "expectedVersion": version,
		"files": []map[string]any{{"id": file["id"]}},
		"links": []map[string]any{{"id": link["id"], "url": link["url"], "name": link["name"]}},
	}
}

func TestHandler_UpdateCorrectsAndAConflictAnswersWithTheVersion(t *testing.T) {
	a := newAPI(t, account.PlanPaid, access.Full)
	doc := a.saved(t, a.base())
	path := a.base() + "/documents/" + doc["id"].(string)

	rec := a.do("PUT", path, editBody(doc, "Corregido", 1))
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	got := decode(t, rec)
	require.Equal(t, "Corregido", got["title"])
	require.Equal(t, float64(2), got["version"])
	require.Equal(t, "Ana", got["corrected"].(map[string]any)["by"])

	rec = a.do("PUT", path, editBody(doc, "Otra vez", 1))
	require.Equal(t, http.StatusConflict, rec.Code)
	body := decode(t, rec)
	require.Equal(t, "document_conflict", body["error"])
	require.Equal(t, float64(2), body["currentVersion"])
	require.NotContains(t, rec.Body.String(), "Otra vez")
}

func TestHandler_UpdateRefusals(t *testing.T) {
	a := newAPI(t, account.PlanPaid, access.Full)
	doc := a.saved(t, a.base())
	path := a.base() + "/documents/" + doc["id"].(string)

	bad := editBody(doc, "", 1)
	require.Equal(t, http.StatusBadRequest, a.do("PUT", path, bad).Code)
	bad = editBody(doc, "x", 1)
	bad["files"] = []map[string]any{{}}
	require.Equal(t, http.StatusBadRequest, a.do("PUT", path, bad).Code)
	require.Equal(t, http.StatusNotFound, a.do("PUT", a.base()+"/documents/"+"00000000-0000-4000-8000-000000000000", editBody(doc, "x", 1)).Code)
	require.Equal(t, http.StatusNotFound, a.do("PUT", a.base()+"/documents/nope", editBody(doc, "x", 1)).Code)
}

func TestHandler_DeleteWorksOnAnyPlanAndTwiceIs404(t *testing.T) {
	a := newAPI(t, account.PlanPaid, access.Full)
	doc := a.saved(t, a.base())
	_, err := a.e.pool.Exec(t.Context(), `UPDATE accounts SET plan = 'free' WHERE id = $1`, a.e.fam.accountID)
	require.NoError(t, err)
	path := a.base() + "/documents/" + doc["id"].(string)

	require.Equal(t, http.StatusNoContent, a.do("DELETE", path, nil).Code)
	require.Equal(t, http.StatusNotFound, a.do("DELETE", path, nil).Code)
	require.Equal(t, http.StatusNotFound, a.do("DELETE", a.base()+"/documents/nope", nil).Code)
	require.Equal(t, http.StatusNotFound, a.do("GET", path, nil).Code)
}

func TestHandler_AddingWithoutThePlanIs422AndEditingTextIsNot(t *testing.T) {
	a := newAPI(t, account.PlanPaid, access.Full)
	doc := a.saved(t, a.base())
	_, err := a.e.pool.Exec(t.Context(), `UPDATE accounts SET plan = 'free' WHERE id = $1`, a.e.fam.accountID)
	require.NoError(t, err)
	path := a.base() + "/documents/" + doc["id"].(string)

	add := editBody(doc, "Estudio", 1)
	add["links"] = append(add["links"].([]map[string]any), map[string]any{"url": "https://nueva.example"})
	rec := a.do("PUT", path, add)
	require.Equal(t, http.StatusUnprocessableEntity, rec.Code)
	require.Equal(t, "documents", decode(t, rec)["reason"])

	require.Equal(t, http.StatusOK, a.do("PUT", path, editBody(doc, "Solo texto", 1)).Code)
}

func TestHandler_ThePersonsOwnDocumentsAreTheirsAndNeverAChilds(t *testing.T) {
	a := newAPI(t, account.PlanPaid, access.Full)
	own := "/accounts/" + a.e.fam.accountID.String()
	doc := a.saved(t, own)

	rec := a.do("GET", own+"/documents", nil)
	require.Equal(t, http.StatusOK, rec.Code)
	require.Len(t, decode(t, rec)["documents"], 1)
	rec = a.do("GET", a.base()+"/documents", nil)
	require.Len(t, decode(t, rec)["documents"], 0, "nothing of the person shows in a child")
	require.Equal(t, http.StatusNotFound, a.do("GET", a.base()+"/documents/"+doc["id"].(string), nil).Code)

	path := own + "/documents/" + doc["id"].(string)
	require.Equal(t, http.StatusOK, a.do("PUT", path, editBody(doc, "Mío", 1)).Code)
	require.Equal(t, http.StatusNoContent, a.do("DELETE", path, nil).Code)
}

func TestHandler_UpdateRefusesAnyUploadsFieldEvenEmptyOrNull(t *testing.T) {
	a := newAPI(t, account.PlanPaid, access.Full)
	doc := a.saved(t, a.base())
	path := a.base() + "/documents/" + doc["id"].(string)

	for name, value := range map[string]any{"empty": []string{}, "null": nil} {
		body := editBody(doc, "Cambiado", 1)
		body["uploads"] = value
		require.Equal(t, http.StatusBadRequest, a.do("PUT", path, body).Code, name)
	}
	// Nothing was written: the version is still 1 and the title is the old one.
	got := decode(t, a.do("GET", path, nil))
	require.Equal(t, float64(1), got["version"])
	require.Equal(t, "Estudio", got["title"])
	// Without the field the edit still works.
	require.Equal(t, http.StatusOK, a.do("PUT", path, editBody(doc, "Cambiado", 1)).Code)
}
