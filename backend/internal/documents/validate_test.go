package documents_test

import (
	"strings"
	"testing"
	"time"

	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/internal/documents"
)

// 2026-12-08 03:00 UTC is still 2026-12-07 in Mexico City.
var clock = time.Date(2026, 12, 8, 3, 0, 0, 0, time.UTC)

func fieldCodes(errs documents.ValidationErrors) map[string]string {
	out := map[string]string{}
	for _, e := range errs {
		out[e.Field] = e.Message
	}
	return out
}

func valid() documents.Input {
	return documents.Input{Title: "Biometría hemática", Type: "lab_test", StudyDate: "2026-12-07"}
}

func TestValidate_TrimsAndLeavesEmptyOptionalsNil(t *testing.T) {
	in := valid()
	in.Title = "  Biometría hemática  "
	in.Place = "   "
	in.Note = "  en ayunas  "
	c, errs := documents.Validate(in, clock)
	require.Empty(t, errs)
	require.Equal(t, "Biometría hemática", c.Title)
	require.Nil(t, c.Place)
	require.Equal(t, "en ayunas", *c.Note)
	require.Equal(t, "2026-12-07", c.StudyDate.Format("2006-01-02"))
}

func TestValidate_EveryFieldHasItsFixedCode(t *testing.T) {
	cases := map[string]struct {
		mutate func(*documents.Input)
		field  string
		code   string
	}{
		"empty title":  {func(in *documents.Input) { in.Title = "  " }, "title", "required"},
		"long title":   {func(in *documents.Input) { in.Title = strings.Repeat("a", 121) }, "title", "too_long"},
		"unknown type": {func(in *documents.Input) { in.Type = "xray" }, "type", "invalid"},
		"empty type":   {func(in *documents.Input) { in.Type = "" }, "type", "invalid"},
		"no date":      {func(in *documents.Input) { in.StudyDate = "" }, "studyDate", "required"},
		"bad date":     {func(in *documents.Input) { in.StudyDate = "ayer" }, "studyDate", "invalid"},
		"tomorrow":     {func(in *documents.Input) { in.StudyDate = "2026-12-08" }, "studyDate", "future"},
		"long place":   {func(in *documents.Input) { in.Place = strings.Repeat("a", 121) }, "place", "too_long"},
		"long note":    {func(in *documents.Input) { in.Note = strings.Repeat("a", 1001) }, "note", "too_long"},
		"bad link":     {func(in *documents.Input) { in.Links = []documents.LinkInput{{URL: "javascript:alert(1)"}} }, "link", "invalid"},
		"http link":    {func(in *documents.Input) { in.Links = []documents.LinkInput{{URL: "http://x.example"}} }, "link", "invalid"},
		"long link name": {func(in *documents.Input) {
			in.Links = []documents.LinkInput{{URL: "https://x.example", Name: strings.Repeat("a", 81)}}
		}, "linkName", "too_long"},
		"blank link":       {func(in *documents.Input) { in.Links = []documents.LinkInput{{URL: "  "}} }, "link", "invalid"},
		"title at the max": {func(in *documents.Input) { in.Title = strings.Repeat("ñ", 120) }, "", ""},
	}
	for name, tc := range cases {
		t.Run(name, func(t *testing.T) {
			in := valid()
			tc.mutate(&in)
			_, errs := documents.Validate(in, clock)
			if tc.field == "" {
				require.Empty(t, errs)
				return
			}
			require.Equal(t, tc.code, fieldCodes(errs)[tc.field])
		})
	}
}

func TestValidate_TodayInMexicoCityIsNotFutureEvenIfUTCAlreadyMovedOn(t *testing.T) {
	in := valid()
	in.StudyDate = "2026-12-07"
	_, errs := documents.Validate(in, clock)
	require.Empty(t, errs)
}

func TestValidate_ErrorsNeverRepeatWhatWasWritten(t *testing.T) {
	in := valid()
	in.Title = strings.Repeat("secreto", 30)
	in.Links = []documents.LinkInput{{URL: "javascript:secreto()"}}
	_, errs := documents.Validate(in, clock)
	require.NotEmpty(t, errs)
	for _, e := range errs {
		require.NotContains(t, e.Message, "secreto")
		require.NotContains(t, e.Field, "secreto")
	}
}

func TestValidate_LinksKeepTheirOrderHostAndTrimmedName(t *testing.T) {
	in := valid()
	in.Links = []documents.LinkInput{
		{URL: " https://Imagenes.Hospital.example:8443/v?id=1 ", Name: "  Visor  "},
		{URL: "https://аpple.example", Name: "   "},
	}
	c, errs := documents.Validate(in, clock)
	require.Empty(t, errs)
	require.Len(t, c.Links, 2)
	require.Equal(t, "https://Imagenes.Hospital.example:8443/v?id=1", c.Links[0].URL)
	require.Equal(t, "imagenes.hospital.example", c.Links[0].Host)
	require.Equal(t, "Visor", *c.Links[0].Name)
	require.Equal(t, "xn--pple-43d.example", c.Links[1].Host)
	require.Nil(t, c.Links[1].Name, "a blank name is no name")
}

func TestCleanFileName(t *testing.T) {
	cases := []struct {
		in, kind, want string
	}{
		{"biometria.pdf", "pdf", "biometria.pdf"},
		{"../../etc/passwd", "pdf", "....etcpasswd"},
		{`C:\Users\Ana\rx.png`, "photo", "C:UsersAnarx.png"},
		{"a\x00b\x07c\nd.pdf", "pdf", "abcd.pdf"},
		{"  ", "photo", "Foto"},
		{"///", "pdf", "Documento.pdf"},
		{"", "pdf", "Documento.pdf"},
		{strings.Repeat("ñ", 200), "pdf", strings.Repeat("ñ", 120)},
	}
	for _, tc := range cases {
		require.Equal(t, tc.want, documents.CleanFileName(tc.in, tc.kind), tc.in)
	}
}

func TestValidate_AnExistingLinkKeepsItsIDAndANewOneHasNone(t *testing.T) {
	in := valid()
	in.Links = []documents.LinkInput{
		{ID: "0b1f6f0e-5a3e-4a43-9a53-2c3f6f0e1a11", URL: "https://a.example"},
		{ID: "not-a-uuid", URL: "https://b.example"},
		{URL: "https://c.example"},
	}
	c, errs := documents.Validate(in, clock)
	require.Empty(t, errs)
	require.NotNil(t, c.Links[0].ID)
	require.Equal(t, "0b1f6f0e-5a3e-4a43-9a53-2c3f6f0e1a11", c.Links[0].ID.String())
	require.Nil(t, c.Links[1].ID)
	require.Nil(t, c.Links[2].ID)
}
