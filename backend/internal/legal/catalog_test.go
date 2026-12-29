package legal

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"strings"
	"testing"
	"testing/fstest"

	"github.com/stretchr/testify/require"
)

// sample is a catalog in memory: entries per list, and the files made from them.
type sample struct {
	lists map[string][]map[string]any
	files fstest.MapFS
}

const sampleConsent = `{"documents":"Acepto","healthData":"Consiento","declaration":"Declaro"}`

func newSample() *sample {
	s := &sample{lists: map[string][]map[string]any{}, files: fstest.MapFS{}}
	for _, list := range []string{Terms, Privacy, Consent} {
		s.add(list, "2027-01-01", true, "")
	}
	return s
}

func (s *sample) add(list, version string, material bool, summary string) map[string]any {
	e := map[string]any{"version": version, "draft": false, "material": material, "summary": summary}
	name, body := list+"/"+version+".md", "# Título\n\n> **BORRADOR** [x]\n\n**Última actualización:** [fecha]\n\n## 1. Uno\n\nTexto "+version+" con [liga](/x).\n"
	if list == Consent {
		name, body = list+"/"+version+".json", sampleConsent
	}
	s.files[name] = &fstest.MapFile{Data: []byte(body)}
	e["sha256"] = hash(body)
	s.lists[list] = append(s.lists[list], e)
	return e
}

func hash(body string) string {
	sum := sha256.Sum256([]byte(strings.ReplaceAll(body, "\r\n", "\n")))
	return hex.EncodeToString(sum[:])
}

func (s *sample) load(t *testing.T) (*Catalog, error) {
	t.Helper()
	b, err := json.Marshal(s.lists)
	require.NoError(t, err)
	s.files["versions.json"] = &fstest.MapFile{Data: b}
	return Load(s.files)
}

func (s *sample) mustLoad(t *testing.T) *Catalog {
	t.Helper()
	c, err := s.load(t)
	require.NoError(t, err)
	return c
}

func TestLoad_CurrentIsTheLastOfEachList(t *testing.T) {
	s := newSample()
	s.add(Terms, "2027-02-01", true, "cambio")
	c := s.mustLoad(t)

	require.Equal(t, Versions{Terms: "2027-02-01", Privacy: "2027-01-01", Consent: "2027-01-01"}, c.Current())
}

func TestSatisfies_FromTheLastMaterialVersionOn(t *testing.T) {
	s := newSample()
	s.add(Terms, "2027-02-01", true, "importante")
	s.add(Terms, "2027-02-01-2", false, "menor")
	s.add(Terms, "2027-03-01", false, "menor otra")
	s.add(Privacy, "2027-02-01", true, "importante")
	c := s.mustLoad(t)

	ok := Versions{Terms: "2027-02-01", Privacy: "2027-02-01", Consent: "2027-01-01"}
	require.True(t, c.Satisfies(ok))
	ok.Terms = "2027-02-01-2"
	require.True(t, c.Satisfies(ok))

	for name, v := range map[string]Versions{
		"terms before the material change":   {Terms: "2027-01-01", Privacy: "2027-02-01", Consent: "2027-01-01"},
		"both changed, only one accepted":    {Terms: "2027-03-01", Privacy: "2027-01-01", Consent: "2027-01-01"},
		"a version no longer listed (draft)": {Terms: "2026-12-01", Privacy: "2027-02-01", Consent: "2027-01-01"},
		"nothing":                            {},
	} {
		require.False(t, c.Satisfies(v), name)
	}
}

func TestDocument_WithoutTitleDraftBlockNorUpdatedLine(t *testing.T) {
	s := newSample()
	c := s.mustLoad(t)

	doc, ok := c.Document(Terms)
	require.True(t, ok)
	require.Equal(t, "## 1. Uno\n\nTexto 2027-01-01 con [liga](/x).\n", doc.Markdown)
	require.Equal(t, Info{Version: "2027-01-01", PublishedOn: "2027-01-01", Draft: false}, doc.Info)

	_, ok = c.Document(Consent)
	require.False(t, ok, "the boxes are not a document")
	_, ok = c.Document("otro")
	require.False(t, ok)
}

func TestPublishedOn_DropsTheSuffix(t *testing.T) {
	s := newSample()
	s.add(Terms, "2027-01-01-2", false, "menor")
	require.Equal(t, "2027-01-01", s.mustLoad(t).Info(Terms).PublishedOn)
}

func TestStripDocument_KeepsLaterQuotesAndReadsWindowsLines(t *testing.T) {
	in := "# T\r\n\r\n> borrador\r\n>\r\n> más\r\n\r\n**Última actualización:** hoy\r\n\r\nUno.\r\n\r\n> una cita\r\n"
	require.Equal(t, "Uno.\n\n> una cita\n", StripDocument(in))
}

func TestConsentTexts(t *testing.T) {
	require.Equal(t, ConsentTexts{Documents: "Acepto", HealthData: "Consiento", Declaration: "Declaro"}, newSample().mustLoad(t).ConsentTexts())
}

func TestDrafts_NamesTheCurrentTextsThatAreDrafts(t *testing.T) {
	s := newSample()
	require.Empty(t, s.mustLoad(t).Drafts())
	s.add(Privacy, "2027-02-01", true, "x")["draft"] = true
	require.Equal(t, []string{Privacy}, s.mustLoad(t).Drafts())
}

func TestChanges_SinceWhatWasAccepted(t *testing.T) {
	s := newSample()
	s.add(Terms, "2027-02-01", true, "uno")
	s.add(Terms, "2027-03-01", false, "dos")
	s.add(Consent, "2027-02-01", false, "casillas")
	c := s.mustLoad(t)

	require.Equal(t, []Change{
		{Document: Terms, Version: "2027-02-01", Material: true, Summary: "uno"},
		{Document: Terms, Version: "2027-03-01", Material: false, Summary: "dos"},
		{Document: Consent, Version: "2027-02-01", Material: false, Summary: "casillas"},
	}, c.Changes(Versions{Terms: "2027-01-01", Privacy: "2027-01-01", Consent: "2027-01-01"}))

	require.Empty(t, c.Changes(c.Current()))

	// A version that is no longer listed: what counts is from the last material change on.
	require.Equal(t, []Change{
		{Document: Terms, Version: "2027-02-01", Material: true, Summary: "uno"},
		{Document: Terms, Version: "2027-03-01", Material: false, Summary: "dos"},
	}, c.Changes(Versions{Terms: "gone", Privacy: "2027-01-01", Consent: "2027-02-01"}))
}

func TestLoad_Errors(t *testing.T) {
	long := strings.Repeat("á", 301)
	cases := map[string]struct {
		break_ func(s *sample)
		want   string
	}{
		"not a date":          {func(s *sample) { s.add(Terms, "hoy", true, "x") }, "AAAA-MM-DD"},
		"impossible date":     {func(s *sample) { s.add(Terms, "2027-13-01", true, "x") }, "AAAA-MM-DD"},
		"suffix one":          {func(s *sample) { s.add(Terms, "2027-02-01-1", true, "x") }, "AAAA-MM-DD"},
		"repeated":            {func(s *sample) { s.add(Terms, "2027-01-01", true, "x") }, "order"},
		"older than the last": {func(s *sample) { s.add(Terms, "2026-01-01", true, "x") }, "order"},
		"suffix out of order": {func(s *sample) {
			s.add(Terms, "2027-02-01-3", true, "x")
			s.add(Terms, "2027-02-01-2", true, "x")
		}, "order"},
		"draft not last": {func(s *sample) {
			s.lists[Terms][0]["draft"] = true
			s.add(Terms, "2027-02-01", true, "x")
		}, "draft"},
		"first not material": {func(s *sample) { s.lists[Terms][0]["material"] = false }, "material"},
		"no summary":         {func(s *sample) { s.add(Terms, "2027-02-01", true, " ") }, "summary"},
		"long summary":       {func(s *sample) { s.add(Terms, "2027-02-01", true, long) }, "summary"},
		"missing file":       {func(s *sample) { delete(s.files, "privacy/2027-01-01.md") }, "privacy/2027-01-01.md"},
		"no sha256":          {func(s *sample) { delete(s.lists[Terms][0], "sha256") }, "sha256"},
		"altered file":       {func(s *sample) { s.files["terms/2027-01-01.md"].Data = []byte("otro") }, "sha256"},
		"brackets": {func(s *sample) {
			body := "## Uno\n\nSomos [nombre].\n"
			s.files["terms/2027-01-01.md"].Data = []byte(body)
			s.lists[Terms][0]["sha256"] = hash(body)
		}, "brackets"},
		"brackets in a box": {func(s *sample) {
			body := `{"documents":"[x]","healthData":"b","declaration":"c"}`
			s.files["consent/2027-01-01.json"].Data = []byte(body)
			s.lists[Consent][0]["sha256"] = hash(body)
		}, "brackets"},
		"empty box": {func(s *sample) {
			body := `{"documents":"a","healthData":"","declaration":"c"}`
			s.files["consent/2027-01-01.json"].Data = []byte(body)
			s.lists[Consent][0]["sha256"] = hash(body)
		}, "three texts"},
		"broken box file": {func(s *sample) {
			s.files["consent/2027-01-01.json"].Data = []byte("{")
			s.lists[Consent][0]["sha256"] = hash("{")
		}, "consent/2027-01-01.json"},
		"empty list": {func(s *sample) { s.lists[Terms] = nil }, "no versions"},
	}
	for name, tc := range cases {
		t.Run(name, func(t *testing.T) {
			s := newSample()
			tc.break_(s)
			_, err := s.load(t)
			require.ErrorContains(t, err, tc.want)
		})
	}

	_, err := Load(fstest.MapFS{})
	require.ErrorContains(t, err, "versions.json")
	_, err = Load(fstest.MapFS{"versions.json": {Data: []byte("{")}})
	require.ErrorContains(t, err, "versions.json")
}

// A draft needs neither a hash nor filled brackets.
func TestLoad_ADraftMayHaveBracketsAndNoHash(t *testing.T) {
	s := newSample()
	e := s.lists[Terms][0]
	e["draft"] = true
	delete(e, "sha256")
	s.files["terms/2027-01-01.md"].Data = []byte("Somos [nombre].\n")
	s.mustLoad(t)
}
