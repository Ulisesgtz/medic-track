package documents

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strconv"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"github.com/Ulisesgtz/medic-track/backend/internal/access"
	"github.com/Ulisesgtz/medic-track/backend/internal/httpx"
	"github.com/Ulisesgtz/medic-track/backend/internal/photos"
)

// Handler serves the documents' routes. Every response goes through the Responder; the title, the place, the note, the links and
// the names of the files only ever travel in JSON bodies, never in an address, a message or error_logs.
type Handler struct {
	service   *Service
	responder *httpx.Responder
}

// NewHandler creates a documents Handler.
func NewHandler(service *Service, responder *httpx.Responder) *Handler {
	return &Handler{service: service, responder: responder}
}

const (
	maxBody       = 128 << 10
	maxUploadBody = 14 << 20
)

type linkRequest struct {
	ID   string  `json:"id"`
	URL  string  `json:"url" example:"https://imagenes.hospital.example/visor?id=abc"`
	Name *string `json:"name"`
} // @name DocumentLinkInput

type fileRequest struct {
	ID       string `json:"id"`
	UploadID string `json:"uploadId"`
} // @name DocumentFileInput

// uploadList remembers whether `uploads` was sent at all (even as [] or null): an edit refuses the field whatever it holds.
type uploadList struct {
	Present bool
	IDs     []string
}

// UnmarshalJSON is only called when the field is in the body, so it marks it present, null included.
func (u *uploadList) UnmarshalJSON(b []byte) error {
	u.Present = true
	return json.Unmarshal(b, &u.IDs)
}

type inputRequest struct {
	Title           string        `json:"title" example:"Radiografía de tórax"`
	Type            string        `json:"type" example:"imaging"`
	StudyDate       string        `json:"studyDate" example:"2026-11-28"`
	Place           *string       `json:"place"`
	Note            *string       `json:"note"`
	Uploads         uploadList    `json:"uploads" swaggertype:"array,string"`
	Files           []fileRequest `json:"files"`
	Links           []linkRequest `json:"links"`
	ExpectedVersion int           `json:"expectedVersion" example:"1"`
} // @name DocumentInput

type uploadRequest struct {
	Kind       string `json:"kind" example:"pdf"`
	Name       string `json:"name" example:"biometria.pdf"`
	DataBase64 string `json:"dataBase64"`
} // @name DocumentUploadInput

type uploadResponse struct {
	UploadID string `json:"uploadId" example:"a1b2c3d4-0000-0000-0000-000000000000"`
	Kind     string `json:"kind" example:"pdf"`
	Size     int    `json:"size" example:"182344"`
	Name     string `json:"name" example:"biometria.pdf"`
} // @name DocumentUpload

type summaryResponse struct {
	ID        string  `json:"id"`
	Title     string  `json:"title"`
	Type      string  `json:"type" example:"lab_test"`
	StudyDate string  `json:"studyDate" example:"2026-10-03"`
	Place     *string `json:"place"`
	FileCount int     `json:"fileCount"`
	LinkCount int     `json:"linkCount"`
	Version   int     `json:"version"`
} // @name DocumentSummary

type listResponse struct {
	Documents     []summaryResponse `json:"documents"`
	CanWrite      bool              `json:"canWrite"`
	PlanAllowsAdd bool              `json:"planAllowsAdd"`
} // @name DocumentList

type fileResponse struct {
	ID   string `json:"id"`
	Kind string `json:"kind" example:"pdf"`
	Name string `json:"name"`
	Size int    `json:"size"`
} // @name DocumentFile

type linkResponse struct {
	ID   string  `json:"id"`
	URL  string  `json:"url"`
	Host string  `json:"host" example:"imagenes.hospital.example"`
	Name *string `json:"name"`
} // @name DocumentLink

type correctedResponse struct {
	At string  `json:"at"`
	By *string `json:"by"`
} // @name DocumentCorrection

type documentResponse struct {
	ID            string             `json:"id"`
	Title         string             `json:"title"`
	Type          string             `json:"type" example:"imaging"`
	StudyDate     string             `json:"studyDate" example:"2026-11-28"`
	Place         *string            `json:"place"`
	Note          *string            `json:"note"`
	Files         []fileResponse     `json:"files"`
	Links         []linkResponse     `json:"links"`
	CreatedAt     string             `json:"createdAt"`
	CreatedBy     *string            `json:"createdBy"`
	Corrected     *correctedResponse `json:"corrected"`
	Version       int                `json:"version"`
	CanWrite      bool               `json:"canWrite"`
	PlanAllowsAdd bool               `json:"planAllowsAdd"`
} // @name DocumentDetail

type errorDoc struct {
	Error   string `json:"error" example:"not_found"`
	Message string `json:"message"`
} // @name DocumentErrorResponse

type photoUnavailableDoc = photos.UnavailableDoc

func formatTime(t time.Time) string { return t.UTC().Format(time.RFC3339) }

func toDocumentResponse(d Document) documentResponse {
	out := documentResponse{
		ID: d.ID.String(), Title: d.Title, Type: d.Type, StudyDate: d.StudyDate, Place: d.Place, Note: d.Note,
		Files: make([]fileResponse, 0, len(d.Files)), Links: make([]linkResponse, 0, len(d.Links)),
		CreatedAt: formatTime(d.CreatedAt), CreatedBy: d.CreatedBy, Version: d.Version, CanWrite: d.CanWrite, PlanAllowsAdd: d.PlanAllowsAdd,
	}
	for _, f := range d.Files {
		out.Files = append(out.Files, fileResponse{ID: f.ID.String(), Kind: f.Kind, Name: f.Name, Size: f.Size})
	}
	for _, l := range d.Links {
		out.Links = append(out.Links, linkResponse{ID: l.ID.String(), URL: l.URL, Host: l.Host, Name: l.Name})
	}
	if d.Corrected != nil {
		out.Corrected = &correctedResponse{At: formatTime(d.Corrected.At), By: d.Corrected.By}
	}
	return out
}

func toListResponse(l Listing) listResponse {
	out := listResponse{Documents: make([]summaryResponse, 0, len(l.Documents)), CanWrite: l.CanWrite, PlanAllowsAdd: l.PlanAllowsAdd}
	for _, d := range l.Documents {
		out.Documents = append(out.Documents, summaryResponse{
			ID: d.ID.String(), Title: d.Title, Type: d.Type, StudyDate: d.StudyDate, Place: d.Place,
			FileCount: d.FileCount, LinkCount: d.LinkCount, Version: d.Version,
		})
	}
	return out
}

func inputOf(req inputRequest) Input {
	in := Input{Title: req.Title, Type: req.Type, StudyDate: req.StudyDate, Uploads: req.Uploads.IDs, UploadsPresent: req.Uploads.Present, ExpectedVersion: req.ExpectedVersion}
	if req.Place != nil {
		in.Place = *req.Place
	}
	if req.Note != nil {
		in.Note = *req.Note
	}
	for _, f := range req.Files {
		in.Files = append(in.Files, FileInput{ID: f.ID, UploadID: f.UploadID})
	}
	for _, l := range req.Links {
		li := LinkInput{ID: l.ID, URL: l.URL}
		if l.Name != nil {
			li.Name = *l.Name
		}
		in.Links = append(in.Links, li)
	}
	return in
}

func actorPtr(id uuid.UUID) *uuid.UUID {
	if id == uuid.Nil {
		return nil
	}
	return &id
}

// who is the session's access turned into the service's Actor.
func who(ctx context.Context) Actor {
	a, _ := access.FromContext(ctx)
	return Actor{AccountID: a.ActorAccountID, Full: a.Level >= access.Full}
}

// subjectParam is the route parameter that names whose documents they are: `{childId}` (a child) or `{accountId}` (the person's own).
func subjectParam(r *http.Request) string {
	if chi.URLParam(r, "childId") != "" {
		return "childId"
	}
	return "accountId"
}

// subjectFor is the Subject a route parameter and its id name.
func subjectFor(param string, id uuid.UUID) Subject {
	if param == "childId" {
		return ChildSubject(id)
	}
	return PersonSubject(id)
}

// notFoundBody is the 404 of a malformed id in the route, whatever the parameter.
func notFoundBody() map[string]string {
	return httpx.ErrorBody("not_found", "Not found")
}

// limitBody is the 422 of a cap: a fixed code, never a value the family wrote.
func limitBody(code, message string) map[string]string {
	return map[string]string{"error": code, "message": message}
}

// writeError maps the domain errors to the contract's answers. The messages are fixed: none repeats what the family wrote.
func (h *Handler) writeError(ctx context.Context, w http.ResponseWriter, err error, actor uuid.UUID, internalMessage string) {
	var verrs ValidationErrors
	var conflict *ConflictError
	status, body := http.StatusInternalServerError, any(nil)
	switch {
	case errors.Is(err, photos.ErrDailyLimit):
		h.responder.WriteJSONUnlogged(w, http.StatusServiceUnavailable, photos.UnavailableBody())
		return
	case errors.As(err, &verrs):
		status, body = http.StatusBadRequest, httpx.ValidationBody("Invalid document", verrs)
	case errors.As(err, &conflict):
		status, body = http.StatusConflict, map[string]any{"error": "document_conflict", "message": "The document was changed by somebody else", "currentVersion": conflict.CurrentVersion}
	default:
		status, body = knownAnswer(err)
	}
	if body == nil {
		h.responder.WriteJSONError(ctx, w, status, "internal_error", internalMessage, actorPtr(actor))
		return
	}
	h.responder.WriteJSON(ctx, w, status, body, actorPtr(actor))
}

// readJSON reads a JSON body of at most max bytes; a body that is too big is the 413 and anything else unreadable the 400, both with
// fixed messages. It returns false after answering.
func (h *Handler) readJSON(w http.ResponseWriter, r *http.Request, max int64, into any) bool {
	ctx := r.Context()
	r.Body = http.MaxBytesReader(w, r.Body, max)
	err := json.NewDecoder(r.Body).Decode(into)
	var tooBig *http.MaxBytesError
	switch {
	case err == nil:
		return true
	case errors.As(err, &tooBig):
		h.responder.WriteJSONError(ctx, w, http.StatusRequestEntityTooLarge, "payload_too_large", "The request is too large", nil)
	default:
		h.responder.WriteJSONError(ctx, w, http.StatusBadRequest, "validation_error", "Malformed JSON body", nil)
	}
	return false
}

// actor is the actor of a request; it must be a known account.
func (h *Handler) actor(w http.ResponseWriter, r *http.Request) (Actor, bool) {
	actor := who(r.Context())
	if actor.AccountID == uuid.Nil {
		h.responder.WriteJSONError(r.Context(), w, http.StatusInternalServerError, "internal_error", "Could not use the documents", nil)
		return Actor{}, false
	}
	return actor, true
}

// List handles GET /children/{childId}/documents and GET /accounts/{accountId}/documents.
//
//	@Summary		The documents of a child: title, type, date, place and how many files and links, newest study first
//	@Description	Any plan. Nothing is read from the bucket and nothing is decrypted. `canWrite` is the level, `planAllowsAdd` the plan.
//	@Tags			documents
//	@Produce		json
//	@Param			childId	path		string	true	"Child UUID"
//	@Success		200		{object}	listResponse
//	@Security		ClerkSession
//	@Failure		401		{object}	errorDoc	"No valid Clerk session"
//	@Failure		403		{object}	errorDoc	"The session has no access to this child"
//	@Router			/children/{childId}/documents [get]
func (h *Handler) List(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	param := subjectParam(r)
	subjectID, ok := h.responder.RouteUUID(w, r, param, notFoundBody(), nil)
	if !ok {
		return
	}
	subject := subjectFor(param, subjectID)
	actor, ok := h.actor(w, r)
	if !ok {
		return
	}
	list, err := h.service.List(ctx, subject, actor)
	if err != nil {
		h.writeError(ctx, w, err, actor.AccountID, "Could not list the documents")
		return
	}
	h.responder.WriteJSON(ctx, w, http.StatusOK, toListResponse(list), actorPtr(actor.AccountID))
}

// Get handles GET /children/{childId}/documents/{documentId}.
//
//	@Summary		One document with its files and its links (opened, with their real domain)
//	@Description	Any plan. 503 `photo_storage_unavailable` when a link cannot be opened.
//	@Tags			documents
//	@Produce		json
//	@Param			childId		path		string	true	"Child UUID"
//	@Param			documentId	path		string	true	"Document UUID"
//	@Success		200			{object}	documentResponse
//	@Security		ClerkSession
//	@Failure		401			{object}	errorDoc			"No valid Clerk session"
//	@Failure		403			{object}	errorDoc			"The session has no access to this child"
//	@Failure		404			{object}	errorDoc			"Not found"
//	@Failure		503			{object}	photoUnavailableDoc	"The storage did not respond"
//	@Router			/children/{childId}/documents/{documentId} [get]
func (h *Handler) Get(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	param := subjectParam(r)
	subjectID, ok := h.responder.RouteUUID(w, r, param, notFoundBody(), nil)
	if !ok {
		return
	}
	subject := subjectFor(param, subjectID)
	actor, ok := h.actor(w, r)
	if !ok {
		return
	}
	id, ok := h.responder.RouteUUID(w, r, "documentId", notFoundBody(), nil)
	if !ok {
		return
	}
	d, err := h.service.Get(ctx, subject, actor, id)
	if err != nil {
		h.writeError(ctx, w, err, actor.AccountID, "Could not read the document")
		return
	}
	h.responder.WriteJSON(ctx, w, http.StatusOK, toDocumentResponse(*d), actorPtr(actor.AccountID))
}

// Create handles POST /children/{childId}/documents.
//
//	@Summary		Save a document with the files waiting and its links
//	@Description	Paid plan (422 `freemium_consultation_limit_exceeded`, `reason: "documents"`, nothing written). At least one file or link.
//	@Description	The files are the ones already uploaded to `document-uploads` by the same person. The links must be https (400 `link`).
//	@Tags			documents
//	@Accept			json
//	@Produce		json
//	@Param			childId	path		string			true	"Child UUID"
//	@Param			payload	body		inputRequest	true	"The document"
//	@Success		201		{object}	documentResponse
//	@Failure		400		{object}	errorDoc			"An invalid field (`details`: field and code)"
//	@Security		ClerkSession
//	@Failure		401		{object}	errorDoc			"No valid Clerk session"
//	@Failure		403		{object}	errorDoc			"The session cannot write here"
//	@Failure		422		{object}	errorDoc			"The plan or a cap"
//	@Failure		503		{object}	photoUnavailableDoc	"The storage did not respond"
//	@Router			/children/{childId}/documents [post]
func (h *Handler) Create(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	param := subjectParam(r)
	subjectID, ok := h.responder.RouteUUID(w, r, param, notFoundBody(), nil)
	if !ok {
		return
	}
	subject := subjectFor(param, subjectID)
	actor, ok := h.actor(w, r)
	if !ok {
		return
	}
	var req inputRequest
	if !h.readJSON(w, r, maxBody, &req) {
		return
	}
	d, err := h.service.Create(ctx, subject, actor, inputOf(req))
	if err != nil {
		h.writeError(ctx, w, err, actor.AccountID, "Could not save the document")
		return
	}
	h.responder.WriteJSON(ctx, w, http.StatusCreated, toDocumentResponse(*d), actorPtr(actor.AccountID))
}

// Update handles PUT /children/{childId}/documents/{documentId}.
//
//	@Summary		Correct a document: the final lists of files and links, with the version the writer saw
//	@Description	Same fields as saving, plus `expectedVersion` and `files` (`{id}` keeps a file, `{uploadId}` attaches a waiting one; the order is the final order).
//	@Description	`uploads` is only for saving (a new document): sending it here is 400 `uploads` `not_allowed`, before anything changes.
//	@Description	Links with `id` are kept (their address and name may change); without it they are new. What is not sent is removed and its objects queued.
//	@Description	Saving the same thing leaves no mark and no new version. Adding a file or a link needs the paid plan (422 `reason: "documents"`); removing and changing texts never do.
//	@Tags			documents
//	@Accept			json
//	@Produce		json
//	@Param			childId		path		string			true	"Child UUID"
//	@Param			documentId	path		string			true	"Document UUID"
//	@Param			payload		body		inputRequest	true	"The document"
//	@Success		200			{object}	documentResponse
//	@Failure		400			{object}	errorDoc			"An invalid field (`details`: field and code)"
//	@Security		ClerkSession
//	@Failure		401			{object}	errorDoc			"No valid Clerk session"
//	@Failure		403			{object}	errorDoc			"The session cannot write here"
//	@Failure		404			{object}	errorDoc			"Not found"
//	@Failure		409			{object}	errorDoc			"`document_conflict` with `currentVersion`"
//	@Failure		422			{object}	errorDoc			"The plan or a cap"
//	@Failure		503			{object}	photoUnavailableDoc	"The storage did not respond"
//	@Router			/children/{childId}/documents/{documentId} [put]
func (h *Handler) Update(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	param := subjectParam(r)
	subjectID, ok := h.responder.RouteUUID(w, r, param, notFoundBody(), nil)
	if !ok {
		return
	}
	subject := subjectFor(param, subjectID)
	actor, ok := h.actor(w, r)
	if !ok {
		return
	}
	id, ok := h.responder.RouteUUID(w, r, "documentId", notFoundBody(), nil)
	if !ok {
		return
	}
	var req inputRequest
	if !h.readJSON(w, r, maxBody, &req) {
		return
	}
	d, err := h.service.Update(ctx, subject, actor, id, inputOf(req))
	if err != nil {
		h.writeError(ctx, w, err, actor.AccountID, "Could not correct the document")
		return
	}
	h.responder.WriteJSON(ctx, w, http.StatusOK, toDocumentResponse(*d), actorPtr(actor.AccountID))
}

// Delete handles DELETE /children/{childId}/documents/{documentId}.
//
//	@Summary		Delete a document for good, with its files and links
//	@Description	Any plan. The objects of its files are queued for deletion in the same transaction.
//	@Tags			documents
//	@Param			childId		path	string	true	"Child UUID"
//	@Param			documentId	path	string	true	"Document UUID"
//	@Success		204
//	@Security		ClerkSession
//	@Failure		401	{object}	errorDoc	"No valid Clerk session"
//	@Failure		403	{object}	errorDoc	"The session cannot write here"
//	@Failure		404	{object}	errorDoc	"Not found"
//	@Router			/children/{childId}/documents/{documentId} [delete]
func (h *Handler) Delete(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	param := subjectParam(r)
	subjectID, ok := h.responder.RouteUUID(w, r, param, notFoundBody(), nil)
	if !ok {
		return
	}
	subject := subjectFor(param, subjectID)
	actor, ok := h.actor(w, r)
	if !ok {
		return
	}
	id, ok := h.responder.RouteUUID(w, r, "documentId", notFoundBody(), nil)
	if !ok {
		return
	}
	if err := h.service.Delete(ctx, subject, actor, id); err != nil {
		h.writeError(ctx, w, err, actor.AccountID, "Could not delete the document")
		return
	}
	h.responder.WriteNoContent(w)
}

// Upload handles POST /children/{childId}/document-uploads.
//
//	@Summary		Upload one file to the waiting zone (24 h) before saving its document
//	@Description	`kind` is `photo` or `pdf`; the server decides by the signature. Photos up to 8 MiB, PDF up to 10 MiB, body up to 14 MiB.
//	@Description	Paid plan. 20 waiting files per person. The file is saved encrypted; 503 when the storage does not answer.
//	@Tags			documents
//	@Accept			json
//	@Produce		json
//	@Param			childId	path		string			true	"Child UUID"
//	@Param			payload	body		uploadRequest	true	"The file"
//	@Success		201		{object}	uploadResponse
//	@Failure		400		{object}	errorDoc			"The file is not an accepted photo or PDF, or is too large"
//	@Security		ClerkSession
//	@Failure		401		{object}	errorDoc			"No valid Clerk session"
//	@Failure		403		{object}	errorDoc			"The session cannot write here"
//	@Failure		413		{object}	errorDoc			"The body is over 14 MiB"
//	@Failure		422		{object}	errorDoc			"The plan or the cap of waiting files"
//	@Failure		503		{object}	photoUnavailableDoc	"The storage did not respond"
//	@Router			/children/{childId}/document-uploads [post]
func (h *Handler) Upload(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	param := subjectParam(r)
	subjectID, ok := h.responder.RouteUUID(w, r, param, notFoundBody(), nil)
	if !ok {
		return
	}
	subject := subjectFor(param, subjectID)
	actor, ok := h.actor(w, r)
	if !ok {
		return
	}
	var req uploadRequest
	if !h.readJSON(w, r, maxUploadBody, &req) {
		return
	}
	data, err := base64.StdEncoding.DecodeString(req.DataBase64)
	if err != nil {
		h.writeError(ctx, w, ValidationErrors{{Field: "file", Message: CodeNotAllowed}}, actor.AccountID, "")
		return
	}
	u, err := h.service.Upload(ctx, subject, actor, UploadInput{Kind: req.Kind, Name: req.Name, Data: data})
	if err != nil {
		h.writeError(ctx, w, err, actor.AccountID, "Could not upload the file")
		return
	}
	h.responder.WriteJSON(ctx, w, http.StatusCreated, uploadResponse{UploadID: u.ID.String(), Kind: u.Kind, Size: u.Size, Name: u.Name}, actorPtr(actor.AccountID))
}

// DeleteUpload handles DELETE /children/{childId}/document-uploads/{uploadId}.
//
//	@Summary		Take back a file that is waiting (before saving the document)
//	@Tags			documents
//	@Param			childId		path	string	true	"Child UUID"
//	@Param			uploadId	path	string	true	"Upload UUID"
//	@Success		204
//	@Security		ClerkSession
//	@Failure		401	{object}	errorDoc	"No valid Clerk session"
//	@Failure		403	{object}	errorDoc	"The session cannot write here"
//	@Failure		404	{object}	errorDoc	"Not waiting, not yours or unknown"
//	@Router			/children/{childId}/document-uploads/{uploadId} [delete]
func (h *Handler) DeleteUpload(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	param := subjectParam(r)
	subjectID, ok := h.responder.RouteUUID(w, r, param, notFoundBody(), nil)
	if !ok {
		return
	}
	subject := subjectFor(param, subjectID)
	actor, ok := h.actor(w, r)
	if !ok {
		return
	}
	id, ok := h.responder.RouteUUID(w, r, "uploadId", notFoundBody(), nil)
	if !ok {
		return
	}
	if err := h.service.DeleteUpload(ctx, subject, actor, id); err != nil {
		h.writeError(ctx, w, err, actor.AccountID, "Could not remove the file")
		return
	}
	h.responder.WriteNoContent(w)
}

// contentTypes is the closed list of types a file is sent with (D8): never what the client said, never anything else.
var contentTypes = map[string]string{
	KindPDF: "application/pdf", KindJPEG: "image/jpeg", KindPNG: "image/png", KindWebP: "image/webp",
}

// File handles GET /children/{childId}/documents/{documentId}/files/{fileId}.
//
//	@Summary		Open one file: binary, with a type of a closed list, as an attachment with a generic name
//	@Description	`Content-Disposition: attachment; filename="documento.<ext>"` (never the family's name), `nosniff`, a sandboxing CSP, `no-store`.
//	@Tags			documents
//	@Produce		application/pdf
//	@Produce		image/jpeg
//	@Param			childId		path		string	true	"Child UUID"
//	@Param			documentId	path		string	true	"Document UUID"
//	@Param			fileId		path		string	true	"File UUID"
//	@Success		200			{file}		binary
//	@Security		ClerkSession
//	@Failure		401			{object}	errorDoc			"No valid Clerk session"
//	@Failure		403			{object}	errorDoc			"The session has no access to this child"
//	@Failure		404			{object}	errorDoc			"Not found"
//	@Failure		503			{object}	photoUnavailableDoc	"The storage did not respond"
//	@Router			/children/{childId}/documents/{documentId}/files/{fileId} [get]
func (h *Handler) File(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	param := subjectParam(r)
	subjectID, ok := h.responder.RouteUUID(w, r, param, notFoundBody(), nil)
	if !ok {
		return
	}
	subject := subjectFor(param, subjectID)
	actor, ok := h.actor(w, r)
	if !ok {
		return
	}
	docID, ok := h.responder.RouteUUID(w, r, "documentId", notFoundBody(), nil)
	if !ok {
		return
	}
	fileID, ok := h.responder.RouteUUID(w, r, "fileId", notFoundBody(), nil)
	if !ok {
		return
	}
	opened, err := h.service.OpenFile(ctx, subject, docID, fileID)
	if err != nil {
		h.writeError(ctx, w, err, actor.AccountID, "Could not open the file")
		return
	}
	contentType, ok := contentTypes[opened.Kind]
	if !ok {
		contentType = "application/octet-stream"
	}
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Content-Security-Policy", "sandbox; default-src 'none'")
	w.Header().Set("Content-Length", strconv.Itoa(len(opened.Data)))
	h.responder.Stream(ctx, w, contentType, "documento."+extensionOf(opened.Kind), actorPtr(actor.AccountID), func(out io.Writer) error {
		_, err := out.Write(opened.Data)
		return err
	})
}

func extensionOf(kind string) string {
	if kind == KindJPEG {
		return "jpg"
	}
	return kind
}

// answer is the fixed reply of a domain error that carries no data.
type answer struct {
	err    error
	status int
	body   any
}

var answers = []answer{
	{ErrPlanRequired, http.StatusUnprocessableEntity, map[string]string{"error": "freemium_consultation_limit_exceeded", "message": "Documents are part of the paid plan", "reason": "documents"}},
	{ErrLimitDocuments, http.StatusUnprocessableEntity, limitBody("document_limit_exceeded", "The limit of documents was reached")},
	{ErrLimitFiles, http.StatusUnprocessableEntity, limitBody("file_limit_exceeded", "The limit of files of a document was reached")},
	{ErrLimitLinks, http.StatusUnprocessableEntity, limitBody("link_limit_exceeded", "The limit of links of a document was reached")},
	{ErrLimitPending, http.StatusUnprocessableEntity, limitBody("pending_upload_limit_exceeded", "Too many files waiting for a document")},
	{photos.ErrStorageUnavailable, http.StatusServiceUnavailable, photos.UnavailableBody()},
	{ErrNotFound, http.StatusNotFound, map[string]string{"error": "not_found", "message": "Not found"}},
	{ErrSubjectNotFound, http.StatusNotFound, map[string]string{"error": "not_found", "message": "Not found"}},
}

// knownAnswer is the status and body of a domain error, or a 500 with no body (the caller words it) for anything else.
func knownAnswer(err error) (int, any) {
	for _, a := range answers {
		if errors.Is(err, a.err) {
			return a.status, a.body
		}
	}
	return http.StatusInternalServerError, nil
}
