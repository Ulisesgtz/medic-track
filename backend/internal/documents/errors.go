package documents

import (
	"errors"
	"strings"

	"github.com/Ulisesgtz/medic-track/backend/internal/httpx"
)

var (
	// ErrNotFound is a document, file or upload that does not exist or belongs to another subject.
	ErrNotFound = errors.New("document not found")
	// ErrSubjectNotFound is a child or a person that does not exist.
	ErrSubjectNotFound = errors.New("document subject not found")
	// ErrDateBeforeBirth is a study date earlier than the child's birth (checked with the child's row locked).
	ErrDateBeforeBirth = errors.New("the study date is before the birth")
	// ErrAttachmentsRequired is a document with neither a file nor a link.
	ErrAttachmentsRequired = errors.New("a document needs a file or a link")
	// ErrUploadInvalid is an upload id that does not exist, is not the writer's, is of another subject, is already attached or expired.
	ErrUploadInvalid = errors.New("the upload cannot be attached")
	// ErrFileRequired, ErrFileNotAllowed and ErrFileTooLarge are what DetectKind answers (400 `file`).
	ErrFileRequired   = errors.New("the file is empty")
	ErrFileNotAllowed = errors.New("the file is not an accepted photo or PDF")
	ErrFileTooLarge   = errors.New("the file is too large")
	// ErrPlanRequired is creating or adding a file or a link without the paid plan (422 `documents`).
	ErrPlanRequired = errors.New("documents need the paid plan")
	// The caps of the subject, the document and the writer (422).
	ErrLimitDocuments = errors.New("the subject reached its limit of documents")
	ErrLimitFiles     = errors.New("the document reached its limit of files")
	ErrLimitLinks     = errors.New("the document reached its limit of links")
	ErrLimitPending   = errors.New("too many uploads waiting")
)

// The codes of a field error: fixed, they never repeat what was written.
const (
	CodeRequired = "required"
	CodeInvalid  = "invalid"
	CodeTooLong  = "too_long"
	CodeFuture   = "future"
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

// ConflictError is an expectedVersion that is not the saved one: somebody else corrected the document first.
type ConflictError struct{ CurrentVersion int }

func (e *ConflictError) Error() string { return "the document was changed by somebody else" }
