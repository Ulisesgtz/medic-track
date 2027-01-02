package ratelimit

import (
	"net/http"

	"github.com/Ulisesgtz/medic-track/backend/internal/httpx"
)

// FileLimits are the limits per person of the routes that receive a file, of those that deliver one and of the downloads of
// all one's data (specs/114). A nil one is turned off.
type FileLimits struct {
	Upload, Download, Export func(http.Handler) http.Handler
}

// NewFileLimits builds them; env gives the value of a variable, or def when it is not set. The place of a request that runs
// is taken first, so one refused for being one too many at once does not count for the hour; the bytes of an upload are
// counted last, so a refused request adds none.
func NewFileLimits(responder *httpx.Responder, who Who, env func(name string, def int) int) FileLimits {
	atOnce := func(perPersonName string, perPerson int, totalName string, total int) func(http.Handler) http.Handler {
		return AtOnce(responder, who, env(perPersonName, perPerson), env(totalName, total))
	}
	perPerson := func(perHourName string, perHour int, perDayName string, perDay int) func(http.Handler) http.Handler {
		return PerPerson(responder, who, env(perHourName, perHour), env(perDayName, perDay))
	}
	return FileLimits{
		Upload: Chain(
			atOnce("UPLOADS_AT_ONCE_PER_PERSON", 3, "UPLOADS_AT_ONCE", 40),
			perPerson("UPLOADS_PER_HOUR", 120, "UPLOADS_PER_DAY", 400),
			BytesPerDay(responder, who, int64(env("UPLOAD_MB_PER_DAY_PER_PERSON", 1024))<<20),
		),
		Download: Chain(
			// 12 at once: the vaccination card asks for up to its 10 photos together.
			atOnce("DOWNLOADS_AT_ONCE_PER_PERSON", 12, "DOWNLOADS_AT_ONCE", 60),
			// 4000 a day: an open consultation is asked again every minute.
			perPerson("FILE_DOWNLOADS_PER_HOUR", 600, "FILE_DOWNLOADS_PER_DAY", 4000),
		),
		Export: perPerson("DATA_EXPORTS_PER_HOUR", 3, "DATA_EXPORTS_PER_DAY", 6),
	}
}
