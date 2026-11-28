package illnesslog

import (
	"errors"
	"strings"

	"github.com/Ulisesgtz/medic-track/backend/internal/httpx"
)

var (
	// ErrNotFound is an entry that doesn't exist or belongs to another subject.
	ErrNotFound = errors.New("illness log entry not found")
	// ErrSubjectNotFound is a child or a person that doesn't exist.
	ErrSubjectNotFound = errors.New("illness log subject not found")
	// ErrForbidden is correcting or deleting an entry somebody else wrote without being able to do everything.
	ErrForbidden = errors.New("illness log entry written by somebody else")
	// ErrLimitExceeded is a subject that already keeps MaxPerSubject entries.
	ErrLimitExceeded = errors.New("the illness log reached its limit of entries")
	// ErrPlanRequired is the chart asked by somebody without the paid plan.
	ErrPlanRequired = errors.New("the illness chart needs the paid plan")
)

// The codes of a field error: fixed, they never repeat what was written (the screen words them).
const (
	CodeEmpty       = "empty"
	CodeInvalid     = "invalid"
	CodeFuture      = "future"
	CodeBeforeBirth = "before_birth"
	CodeOutOfRange  = "out_of_range"
	CodeTooLong     = "too_long"
)

// ValidationErrors are the invalid fields of an input.
type ValidationErrors []httpx.FieldError

func (v ValidationErrors) Error() string {
	fields := make([]string, 0, len(v))
	for _, e := range v {
		fields = append(fields, e.Field)
	}
	return "invalid fields: " + strings.Join(fields, ", ")
}

// ConflictError is an expectedVersion that is not the saved one: somebody else corrected the entry first.
type ConflictError struct{ CurrentVersion int }

func (e *ConflictError) Error() string { return "the entry was changed by somebody else" }
