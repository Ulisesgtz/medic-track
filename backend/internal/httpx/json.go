// Package httpx holds the shared HTTP response mechanism used by every
// handler package, so the JSON error envelope shape — and, per
// specs/002-registro-log-errores, the automatic error logging hook — are
// defined in exactly one place.
package httpx

import (
	"context"
	"encoding/json"
	"io"
	"log"
	"net/http"
	"runtime"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"github.com/Ulisesgtz/medic-track/backend/internal/errorlog"
)

// Recorder persists an error log entry. Satisfied by *errorlog.Repository;
// kept as an interface here (consumer-defined, per the project's Go
// conventions) so httpx doesn't depend on how entries are actually stored.
type Recorder interface {
	Create(ctx context.Context, e *errorlog.Entry) error
}

// recordTimeout bounds the background write so a slow/unavailable database
// can never pile up goroutines.
const recordTimeout = 2 * time.Second

// Responder writes JSON HTTP responses and, for every 4xx/5xx response,
// automatically records an errorlog.Entry via the injected Recorder — no
// handler has to call anything extra to get a response logged (FR-001,
// FR-006 of specs/002-registro-log-errores).
type Responder struct {
	recorder Recorder
}

// NewResponder creates a Responder backed by the given Recorder.
func NewResponder(recorder Recorder) *Responder {
	return &Responder{recorder: recorder}
}

// WriteJSON writes body as a JSON response with the given status code. If
// status is a 4xx/5xx, it also records an error log entry in the
// background — this is the single choke point every error response (even
// ones with a custom body shape beyond {error, message}) passes through.
func (r *Responder) WriteJSON(ctx context.Context, w http.ResponseWriter, status int, body any, accountID *uuid.UUID) {
	writeJSONBody(w, status, body)

	r.record(ctx, status, extractMessage(body, status), accountID)
}

// ErrorBody is the {"error": code, "message": message} envelope, defined here once so WriteJSONError and callers that
// pass a ready body (RouteUUID) share the same shape.
func ErrorBody(code, message string) map[string]string {
	return map[string]string{"error": code, "message": message}
}

// RouteUUID parses the chi route parameter `param` as a UUID. When it is malformed it answers 404 with `notFound` as the
// body (same encoding as WriteJSON) and returns false; error_logs attributes the entry to RouteUUID's caller, so each
// handler keeps its own file/line.
func (r *Responder) RouteUUID(w http.ResponseWriter, req *http.Request, param string, notFound any, accountID *uuid.UUID) (uuid.UUID, bool) {
	id, err := uuid.Parse(chi.URLParam(req, param))
	if err == nil {
		return id, true
	}
	writeJSONBody(w, http.StatusNotFound, notFound)

	r.record(req.Context(), http.StatusNotFound, extractMessage(notFound, http.StatusNotFound), accountID)
	return uuid.Nil, false
}

// writeJSONBody is the one encoding of a JSON response: header, status and body.
func writeJSONBody(w http.ResponseWriter, status int, body any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(body)
}

// WriteJSONError writes a {"error": code, "message": message} JSON body and
// records an error log entry (see WriteJSON).
func (r *Responder) WriteJSONError(ctx context.Context, w http.ResponseWriter, status int, code, message string, accountID *uuid.UUID) {
	writeJSONBody(w, status, ErrorBody(code, message))

	r.record(ctx, status, message, accountID)
}

// WriteJSONErrorUnlogged writes the same body as WriteJSONError but does NOT record an error_logs entry. It exists for
// the answers anyone on the internet can provoke without a session or a valid token (a missing session's 401, a bad
// reminder token's 403): they carry no account and no information, and logging each one would let a script fill the
// table and bury the real errors. Every other error response keeps going through WriteJSONError.
func (r *Responder) WriteJSONErrorUnlogged(w http.ResponseWriter, status int, code, message string) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(map[string]string{"error": code, "message": message})
}

// WriteJSONUnlogged is WriteJSONErrorUnlogged with a body of its own shape. Only for answers that are an expected state and
// would be repeated on every screen (a paused account's 409, Clerk's "verify it's you" 403, specs/070); never for a failure.
func (r *Responder) WriteJSONUnlogged(w http.ResponseWriter, status int, body any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(body)
}

// StreamFailedMessage is the fixed error_logs message of a download that broke half way (specs/070).
const StreamFailedMessage = "The file download failed while it was being sent"

// Stream sends a file (not JSON) as a 200 download, writing it as `write` produces it, so a large file is never held in
// memory (specs/070, the data export). Errors found BEFORE calling Stream are still written with WriteJSONError as always;
// Stream is only for once the file can be sent. If `write` fails half way the status can no longer change: the failure is
// recorded in error_logs with a fixed message (never the error's text, which could name a file or its content) and the
// connection is cut, so the client sees a failed download instead of a short file that looks complete.
func (r *Responder) Stream(ctx context.Context, w http.ResponseWriter, contentType, filename string, accountID *uuid.UUID, write func(io.Writer) error) {
	w.Header().Set("Content-Type", contentType)
	w.Header().Set("Content-Disposition", `attachment; filename="`+filename+`"`)
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(http.StatusOK)
	if err := write(w); err != nil {
		r.record(ctx, http.StatusInternalServerError, StreamFailedMessage, accountID)
		panic(http.ErrAbortHandler) // net/http closes the connection without logging a stack
	}
}

// record captures the call site of whichever public method invoked it
// (skip=2: 0=record's own frame, 1=WriteJSON/WriteJSONError/RouteUUID's frame,
// 2=their caller; every one of them must call record directly) and persists the entry in a detached background
// goroutine, so a failing or slow database NEVER delays or breaks the HTTP
// response that has already been written (FR-005, SC-004). This is also the
// single place that decides whether a response counts as "loggable"
// (status >= 400) — WriteJSON and WriteJSONError both delegate here instead
// of each carrying their own copy of that check, so they can never disagree.
func (r *Responder) record(ctx context.Context, status int, message string, accountID *uuid.UUID) {
	if status < 400 {
		return
	}

	_, file, line, ok := runtime.Caller(2)
	if !ok {
		file, line = "unknown", 0
	}

	endpoint := endpointFromContext(ctx)
	httpStatus := status

	go func() {
		recordCtx, cancel := context.WithTimeout(context.Background(), recordTimeout)
		defer cancel()

		entry := &errorlog.Entry{
			Message:    message,
			HTTPStatus: &httpStatus,
			Endpoint:   endpoint,
			File:       file,
			Line:       line,
			AccountID:  accountID,
		}
		if err := r.recorder.Create(recordCtx, entry); err != nil {
			log.Printf("httpx: failed to record error log entry: %v", err)
		}
	}()
}

// endpointFromContext prefers chi's templated route pattern (e.g.
// "/catalog/countries/{countryCode}/states") over the literal request path,
// so entries group by endpoint rather than fragmenting by parameter value
// (see research.md). Falls back to the literal path when no route context
// is available (e.g. a unit test calling the Responder directly).
func endpointFromContext(ctx context.Context) string {
	if rc := chi.RouteContext(ctx); rc != nil {
		if pattern := rc.RoutePattern(); pattern != "" {
			return pattern
		}
	}
	return ""
}

// extractMessage best-effort pulls a "message" field out of an arbitrary
// response body, since several error responses carry a custom shape beyond
// {error, message} (e.g. the freemium-limit 422 also has limit/received).
func extractMessage(body any, status int) string {
	switch b := body.(type) {
	case map[string]string:
		if m, ok := b["message"]; ok {
			return m
		}
	case map[string]any:
		if m, ok := b["message"].(string); ok {
			return m
		}
	}
	return http.StatusText(status)
}

// WriteNoContent answers 204 with no body (a report accepted, specs/072). It is a success, so there is nothing to log.
func (r *Responder) WriteNoContent(w http.ResponseWriter) {
	w.WriteHeader(http.StatusNoContent)
}
