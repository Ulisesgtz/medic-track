// Package documents keeps the studies and papers a family uploads for a child or for a person (specs/103-documentos-y-estudios): a
// title, a type of a closed catalog, the date of the study, a place, a note, files (photos and PDFs, encrypted in the bucket of
// spec 084) and https links (encrypted in the database). The app stores and opens; it never reads a file, never visits a link and
// never interprets anything (Principio I). Titles, places, notes, links and file names only travel in JSON bodies: never in an
// address, a message or error_logs.
package documents

import (
	"time"

	"github.com/google/uuid"
)

// The limits of the spec (data-model.md). The caps of a subject are revisited inside the writing transaction.
const (
	MaxPerSubject = 300
	MaxFiles      = 10
	MaxLinks      = 5
	MaxPending    = 20
	MaxPhotoBytes = 8 << 20
	MaxPDFBytes   = 10 << 20
	PendingTTL    = 24 * time.Hour

	maxTitle    = 120
	maxPlace    = 120
	maxNote     = 1000
	maxLinkName = 80
	maxFileName = 120
)

// The types of document (the catalog is closed: the CHECK of migration 0046 has the same list).
const (
	TypeLabTest        = "lab_test"
	TypeImaging        = "imaging"
	TypeInsurance      = "insurance"
	TypeCertificate    = "certificate"
	TypeMedicalSummary = "medical_summary"
	TypeOther          = "other"
)

var types = map[string]bool{
	TypeLabTest: true, TypeImaging: true, TypeInsurance: true, TypeCertificate: true, TypeMedicalSummary: true, TypeOther: true,
}

// The kinds of a stored file, detected by its signature.
const (
	KindJPEG = "jpeg"
	KindPNG  = "png"
	KindWebP = "webp"
	KindPDF  = "pdf"
)

// The intent the app declares when it uploads: a photo or a PDF. The server decides by the signature and refuses a mismatch.
const (
	IntentPhoto = "photo"
	IntentPDF   = "pdf"
)

// Subject is whose documents they are: a child (ChildID set, AccountID the owner) or a person (ChildID nil, AccountID the person).
type Subject struct {
	ChildID   *uuid.UUID
	AccountID uuid.UUID
}

// ChildSubject is the documents of a child.
func ChildSubject(childID uuid.UUID) Subject { return Subject{ChildID: &childID} }

// PersonSubject is the documents of the person of an account.
func PersonSubject(accountID uuid.UUID) Subject { return Subject{AccountID: accountID} }

// IsChild is whether the documents are a child's.
func (s Subject) IsChild() bool { return s.ChildID != nil }

// LinkInput is a link as the parent sent it. ID is set when an edit keeps an existing link.
type LinkInput struct {
	ID   string
	URL  string
	Name string
}

// FileInput is one file of the final list of an edit: ID keeps a file the document has, UploadID attaches a waiting one. The
// order of the list is the final order.
type FileInput struct {
	ID       string
	UploadID string
}

// Input is what a parent sends to create or edit a document. StudyDate is YYYY-MM-DD.
type Input struct {
	Title           string
	Type            string
	StudyDate       string
	Place           string
	Note            string
	Uploads         []string
	UploadsPresent  bool // the body had an `uploads` field, even empty or null
	Files           []FileInput
	Links           []LinkInput
	ExpectedVersion int
}

// Link is a link that passed CheckLink. Host is the real domain in punycode (what the screen shows), and ID is empty for a new one.
type Link struct {
	ID   *uuid.UUID
	URL  string
	Host string
	Name *string
}

// Cleaned is an Input that passed validation: trimmed, the empty optionals as nil, the date parsed.
type Cleaned struct {
	Title     string
	Type      string
	StudyDate time.Time
	Place     *string
	Note      *string
	Links     []Link
}

// Upload is a file waiting in the zone of uploads: saved in the bucket, not yet attached to a document.
type Upload struct {
	ID   uuid.UUID
	Kind string
	Size int
	Name string
}

// File is a file attached to a document, as the detail shows it (never its bytes).
type File struct {
	ID   uuid.UUID
	Kind string
	Name string
	Size int
}

// Correction is who corrected a document and when.
type Correction struct {
	At time.Time
	By *string
}

// Document is a saved document as the detail shows it: the links already opened (never kept in the clear in the database) and
// the first names of who added and who corrected it. CanWrite and PlanAllowsAdd are the service's.
type Document struct {
	ID            uuid.UUID
	Title         string
	Type          string
	StudyDate     string
	Place         *string
	Note          *string
	Files         []File
	Links         []Link
	CreatedAt     time.Time
	CreatedBy     *string
	Corrected     *Correction
	Version       int
	CanWrite      bool
	PlanAllowsAdd bool
}

// Summary is a document as the list shows it: counts, no files and no links (nothing is read from the bucket).
type Summary struct {
	ID        uuid.UUID
	Title     string
	Type      string
	StudyDate string
	Place     *string
	FileCount int
	LinkCount int
	Version   int
}

// Listing is the list of a subject's documents.
type Listing struct {
	Documents     []Summary
	CanWrite      bool
	PlanAllowsAdd bool
}
