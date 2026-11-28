package illnesslog_test

import (
	"math"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/internal/illnesslog"
)

var clock = time.Date(2026, 12, 3, 9, 10, 0, 0, time.UTC)

func f(v float64) *float64 { return &v }

func at(d time.Duration) string { return clock.Add(d).Format(time.RFC3339) }

func fieldCodes(errs illnesslog.ValidationErrors) map[string]string {
	out := map[string]string{}
	for _, e := range errs {
		out[e.Field] = e.Message
	}
	return out
}

func TestValidate_AcceptsEachWayToWriteAnEntry(t *testing.T) {
	c, errs := illnesslog.Validate(illnesslog.Input{RecordedAt: at(0), Temperature: f(38.5), MeasureSite: "axillary"}, clock)
	require.Empty(t, errs)
	require.Equal(t, 385, *c.TemperatureTenths)
	require.Equal(t, "axillary", *c.MeasureSite)

	c, errs = illnesslog.Validate(illnesslog.Input{RecordedAt: at(-48 * time.Hour), SymptomCodes: []string{"cough", "cough", " fever "}}, clock)
	require.Empty(t, errs)
	require.Equal(t, []string{"cough", "fever"}, c.SymptomCodes, "repeated codes are dropped")

	c, errs = illnesslog.Validate(illnesslog.Input{RecordedAt: at(0), Note: "  vomitó una vez  "}, clock)
	require.Empty(t, errs)
	require.Equal(t, "vomitó una vez", *c.Note)
	require.Nil(t, c.TemperatureTenths)
	require.Nil(t, c.MeasureSite)
}

func TestValidate_NothingWritten(t *testing.T) {
	_, errs := illnesslog.Validate(illnesslog.Input{RecordedAt: at(0), Note: "   "}, clock)
	require.Equal(t, map[string]string{"entry": "empty"}, fieldCodes(errs))
}

func TestValidate_TheHour(t *testing.T) {
	_, errs := illnesslog.Validate(illnesslog.Input{RecordedAt: at(10 * time.Minute), Note: "x"}, clock)
	require.Equal(t, "future", fieldCodes(errs)["recordedAt"])

	_, errs = illnesslog.Validate(illnesslog.Input{RecordedAt: at(4 * time.Minute), Note: "x"}, clock)
	require.Empty(t, errs, "a clock a little fast is allowed")

	_, errs = illnesslog.Validate(illnesslog.Input{RecordedAt: "ayer", Note: "x"}, clock)
	require.Equal(t, "invalid", fieldCodes(errs)["recordedAt"])

	_, errs = illnesslog.Validate(illnesslog.Input{RecordedAt: at(0), Note: "x", UTCOffsetMinutes: 900}, clock)
	require.Equal(t, "invalid", fieldCodes(errs)["utcOffsetMinutes"])
	_, errs = illnesslog.Validate(illnesslog.Input{RecordedAt: at(0), Note: "x", UTCOffsetMinutes: -360}, clock)
	require.Empty(t, errs)
}

func TestValidate_TheTemperatureIsOnlyACheckOfTheCapture(t *testing.T) {
	for _, v := range []float64{385, 3.85, 29.9, 45.1, 38.55, -1, 0} {
		_, errs := illnesslog.Validate(illnesslog.Input{RecordedAt: at(0), Temperature: f(v)}, clock)
		require.Equal(t, map[string]string{"temperature": "out_of_range"}, fieldCodes(errs), "%v", v)
	}
	for _, v := range []float64{30, 36.6, 38, 40.1, 45} {
		_, errs := illnesslog.Validate(illnesslog.Input{RecordedAt: at(0), Temperature: f(v)}, clock)
		require.Empty(t, errs, "%v", v)
	}
}

func TestValidate_TheSiteNeedsATemperatureAndTheList(t *testing.T) {
	_, errs := illnesslog.Validate(illnesslog.Input{RecordedAt: at(0), Note: "x", MeasureSite: "oral"}, clock)
	require.Equal(t, "invalid", fieldCodes(errs)["measureSite"])
	_, errs = illnesslog.Validate(illnesslog.Input{RecordedAt: at(0), Temperature: f(37), MeasureSite: "knee"}, clock)
	require.Equal(t, "invalid", fieldCodes(errs)["measureSite"])
	for _, s := range []string{"axillary", "oral", "rectal", "ear", "forehead"} {
		_, errs = illnesslog.Validate(illnesslog.Input{RecordedAt: at(0), Temperature: f(37), MeasureSite: s}, clock)
		require.Empty(t, errs, s)
	}
}

func TestValidate_NoteSymptomsAndConsultation(t *testing.T) {
	_, errs := illnesslog.Validate(illnesslog.Input{RecordedAt: at(0), Note: strings.Repeat("á", 501)}, clock)
	require.Equal(t, map[string]string{"note": "too_long"}, fieldCodes(errs))
	_, errs = illnesslog.Validate(illnesslog.Input{RecordedAt: at(0), Note: strings.Repeat("á", 500)}, clock)
	require.Empty(t, errs)

	_, errs = illnesslog.Validate(illnesslog.Input{RecordedAt: at(0), SymptomCodes: []string{"cough", " "}}, clock)
	require.Equal(t, "invalid", fieldCodes(errs)["symptomCodes"])
	many := make([]string, 31)
	for i := range many {
		many[i] = "s" + string(rune('a'+i))
	}
	_, errs = illnesslog.Validate(illnesslog.Input{RecordedAt: at(0), SymptomCodes: many}, clock)
	require.Equal(t, "invalid", fieldCodes(errs)["symptomCodes"])

	_, errs = illnesslog.Validate(illnesslog.Input{RecordedAt: at(0), Note: "x", ConsultationID: "no-es-uuid"}, clock)
	require.Equal(t, "invalid", fieldCodes(errs)["consultationId"])
	id := uuid.New()
	c, errs := illnesslog.Validate(illnesslog.Input{RecordedAt: at(0), Note: "x", ConsultationID: id.String()}, clock)
	require.Empty(t, errs)
	require.Equal(t, id, *c.ConsultationID)
}

func TestValidate_ErrorsNeverRepeatWhatWasWritten(t *testing.T) {
	secret := "mi-hijo-tiene-una-enfermedad-rara"
	_, errs := illnesslog.Validate(illnesslog.Input{RecordedAt: at(0), Temperature: f(99), Note: strings.Repeat(secret, 30)}, clock)
	require.NotEmpty(t, errs)
	require.NotContains(t, errs.Error(), secret)
	for _, e := range errs {
		require.NotContains(t, e.Message, secret)
	}
}

func TestValidate_TheOffsetOfTheClockHasALimit(t *testing.T) {
	for _, minutes := range []int{-840, 0, 840} {
		c, errs := illnesslog.Validate(illnesslog.Input{RecordedAt: at(0), Note: "x", UTCOffsetMinutes: minutes}, clock)
		require.Empty(t, errs, "%d", minutes)
		require.Equal(t, minutes, c.UTCOffsetMinutes)
	}
	for _, minutes := range []int{-841, 841} {
		c, errs := illnesslog.Validate(illnesslog.Input{RecordedAt: at(0), Note: "x", UTCOffsetMinutes: minutes}, clock)
		require.Equal(t, map[string]string{"utcOffsetMinutes": "invalid"}, fieldCodes(errs), "%d", minutes)
		require.Zero(t, c.UTCOffsetMinutes, "a refused offset is not kept")
	}
}

func TestValidate_ThirtySymptomsAreTheMostAndABlankOneIsTheOnlyError(t *testing.T) {
	thirty := make([]string, 30)
	for i := range thirty {
		thirty[i] = "s" + string(rune('a'+i))
	}
	c, errs := illnesslog.Validate(illnesslog.Input{RecordedAt: at(0), SymptomCodes: thirty}, clock)
	require.Empty(t, errs)
	require.Len(t, c.SymptomCodes, 30)

	_, errs = illnesslog.Validate(illnesslog.Input{RecordedAt: at(0), SymptomCodes: []string{" "}}, clock)
	require.Equal(t, map[string]string{"symptomCodes": "invalid"}, fieldCodes(errs), "a bad field is not also «nothing written»")
}

func TestValidate_ATemperatureIsKeptToTheTenth(t *testing.T) {
	for v, tenths := range map[float64]int{30: 300, 36.6: 366, 38.1: 381, 45: 450} {
		c, errs := illnesslog.Validate(illnesslog.Input{RecordedAt: at(0), Temperature: f(v)}, clock)
		require.Empty(t, errs)
		require.Equal(t, tenths, *c.TemperatureTenths, "%v", v)
	}
	for _, v := range []float64{29.99, 45.01, 38.51} {
		_, errs := illnesslog.Validate(illnesslog.Input{RecordedAt: at(0), Temperature: f(v)}, clock)
		require.Equal(t, "out_of_range", fieldCodes(errs)["temperature"], "%v", v)
	}
}

func TestValidate_NotANumberOrInfinityIsNotATemperature(t *testing.T) {
	for _, v := range []float64{math.NaN(), math.Inf(1), math.Inf(-1)} {
		_, errs := illnesslog.Validate(illnesslog.Input{RecordedAt: at(0), Temperature: f(v)}, clock)
		require.Equal(t, map[string]string{"temperature": "out_of_range"}, fieldCodes(errs), "%v", v)
	}
}

func TestValidate_ABadHourDoesNotHideThatNothingWasWritten(t *testing.T) {
	_, errs := illnesslog.Validate(illnesslog.Input{RecordedAt: "ayer"}, clock)
	require.Equal(t, map[string]string{"recordedAt": "invalid", "entry": "empty"}, fieldCodes(errs))
}
