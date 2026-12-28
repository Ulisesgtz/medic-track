package legal

import (
	"encoding/json"
	"os"
	"regexp"
	"testing"

	"github.com/stretchr/testify/require"
)

// ownerDir is legal/ at the root of the repository, where the owner edits the texts and from where the site publishes them.
const ownerDir = "../../../legal/"

func TestRealCatalog_Loads(t *testing.T) {
	c, err := LoadEmbedded()
	require.NoError(t, err)
	require.True(t, c.Current().Complete())
	require.NotPanics(t, func() { Embedded() })
}

// The API and the site must say the same (D4): editing legal/*.md forces deciding what it means for who already accepted.
func TestRealCatalog_SaysWhatTheOwnersDocumentsSay(t *testing.T) {
	c := Embedded()
	for list, file := range map[string]string{Terms: "terminos-y-condiciones.md", Privacy: "aviso-de-privacidad.md"} {
		raw, err := os.ReadFile(ownerDir + file)
		require.NoError(t, err)
		doc, _ := c.Document(list)

		step := "La última versión es borrador: copia legal/" + file + " sobre backend/internal/legal/texts/" + list + "/" + doc.Version + ".md."
		if !doc.Draft {
			step = "La última versión es final: agrega una versión nueva en backend/internal/legal/texts/" + list + "/ y su renglón en versions.json, decide `material` (¿obliga a aceptar de nuevo?) y escribe `summary`."
		}
		require.True(t, StripDocument(string(raw)) == doc.Markdown, "legal/%s cambió. %s", file, step)
	}
}

// A text the lawyer has not reviewed is never published as final (D5).
func TestRealCatalog_OnlyAReviewedTextIsFinal(t *testing.T) {
	raw, err := os.ReadFile(ownerDir + "estado.json")
	require.NoError(t, err)
	var state struct {
		ReviewedByLawyer bool `json:"reviewedByLawyer"`
	}
	require.NoError(t, json.Unmarshal(raw, &state))

	c := Embedded()
	for list, entries := range c.entries {
		for _, e := range entries {
			require.True(t, e.Draft || state.ReviewedByLawyer,
				"%s %s no es borrador: legal/estado.json debe tener reviewedByLawyer: true", list, e.Version)
		}
	}
}

// Principio I and FR-005: the boxes are about consent, never about anybody's health.
func TestRealCatalog_TheBoxesDoNotInterpretHealth(t *testing.T) {
	forbidden := regexp.MustCompile(`(?i)riesgo|peligro|grave|urgente|sin alergias|sin padecimientos|alerta|cuidado|debes|recomend|normal|no se comparten con terceros`)
	boxes := Embedded().ConsentTexts()
	for _, text := range []string{boxes.Documents, boxes.HealthData, boxes.Declaration} {
		require.NotRegexp(t, forbidden, text)
	}
	require.Contains(t, boxes.Documents, "(/terminos)")
	require.Contains(t, boxes.Documents, "(/aviso-de-privacidad)")
}
