package doctorlink_test

import (
	"strings"
	"testing"
	"time"

	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/internal/doctorlink"
)

func TestParseSections(t *testing.T) {
	got, err := doctorlink.ParseSections([]string{"growth", "consultations"})
	require.NoError(t, err)
	require.Equal(t, []doctorlink.Section{doctorlink.SectionGrowth, doctorlink.SectionConsultations}, got)

	all, err := doctorlink.ParseSections([]string{"consultations", "record", "vaccinations", "growth"})
	require.NoError(t, err)
	require.Len(t, all, 4)

	for name, in := range map[string][]string{
		"nil":       nil,
		"empty":     {},
		"unknown":   {"consultations", "diagnosis"},
		"repeated":  {"record", "record"},
		"too many":  {"consultations", "record", "vaccinations", "growth", "growth"},
		"uppercase": {"Record"},
		"blank":     {""},
	} {
		_, err := doctorlink.ParseSections(in)
		require.ErrorIs(t, err, doctorlink.ErrInvalidSections, name)
	}
}

func TestParseValidity(t *testing.T) {
	for in, want := range map[string]time.Duration{"24h": 24 * time.Hour, "7d": 168 * time.Hour, "30d": 720 * time.Hour} {
		v, err := doctorlink.ParseValidity(in)
		require.NoError(t, err, in)
		require.Equal(t, want, v.Duration())
	}
	for _, in := range []string{"", "1h", "7D", "14d", " 7d", "forever"} {
		_, err := doctorlink.ParseValidity(in)
		require.ErrorIs(t, err, doctorlink.ErrInvalidValidity, in)
	}
}

func TestNormalizeNote(t *testing.T) {
	ptr := func(s string) *string { return &s }

	got, err := doctorlink.NormalizeNote(nil)
	require.NoError(t, err)
	require.Nil(t, got)

	for _, blank := range []string{"", "   ", "\n\t "} {
		got, err = doctorlink.NormalizeNote(ptr(blank))
		require.NoError(t, err)
		require.Nil(t, got, "blank note becomes nil")
	}

	got, err = doctorlink.NormalizeNote(ptr("  Dra. Pérez  "))
	require.NoError(t, err)
	require.Equal(t, "Dra. Pérez", *got)

	exactly := strings.Repeat("ñ", 60) // 60 runes, 120 bytes
	got, err = doctorlink.NormalizeNote(ptr(exactly))
	require.NoError(t, err)
	require.Equal(t, exactly, *got)

	_, err = doctorlink.NormalizeNote(ptr(strings.Repeat("ñ", 61)))
	require.ErrorIs(t, err, doctorlink.ErrInvalidNote)
}

func TestState(t *testing.T) {
	now := time.Date(2026, 12, 9, 12, 0, 0, 0, time.UTC)
	past, future := now.Add(-time.Hour), now.Add(time.Hour)

	require.Equal(t, doctorlink.StateActive, doctorlink.State(doctorlink.Link{ExpiresAt: future}, now))
	require.Equal(t, doctorlink.StateExpired, doctorlink.State(doctorlink.Link{ExpiresAt: past}, now))
	require.Equal(t, doctorlink.StateExpired, doctorlink.State(doctorlink.Link{ExpiresAt: now}, now), "expires_at <= now is expired")
	require.Equal(t, doctorlink.StateRevoked, doctorlink.State(doctorlink.Link{ExpiresAt: future, RevokedAt: &past}, now))
	require.Equal(t, doctorlink.StateRevoked, doctorlink.State(doctorlink.Link{ExpiresAt: past, RevokedAt: &past}, now), "revoked wins over expired")
}

func TestEndedAt(t *testing.T) {
	cut := time.Date(2026, 12, 1, 0, 0, 0, 0, time.UTC)
	expires := cut.Add(48 * time.Hour)
	require.Equal(t, cut, doctorlink.Link{ExpiresAt: expires, RevokedAt: &cut}.EndedAt())
	require.Equal(t, expires, doctorlink.Link{ExpiresAt: expires}.EndedAt())
}
