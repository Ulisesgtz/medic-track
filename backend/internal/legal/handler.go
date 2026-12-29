package legal

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"github.com/Ulisesgtz/medic-track/backend/internal/httpx"
)

// The largest body of an acceptance, the same limit as POST /accounts.
const maxAcceptanceBodyBytes = 1 << 20

// Handler exposes the public reading of the legal texts and what an account does about them.
type Handler struct {
	catalog   *Catalog
	repo      *Repository
	responder *httpx.Responder
}

// NewHandler creates a legal Handler over the repository and its catalog.
func NewHandler(repo *Repository, responder *httpx.Responder) *Handler {
	return &Handler{catalog: repo.Catalog(), repo: repo, responder: responder}
}

// Repository is where the acceptances are kept: the router builds RequireAccepted over it.
func (h *Handler) Repository() *Repository { return h.repo }

type versionResponse struct {
	Version     string `json:"version" example:"2026-12-28"`
	PublishedOn string `json:"publishedOn" example:"2026-12-28"`
	Draft       bool   `json:"draft" example:"true"`
} // @name LegalVersion

type consentResponse struct {
	Version string `json:"version" example:"2026-12-28"`
	ConsentTexts
} // @name LegalConsent

type currentResponse struct {
	Terms   versionResponse `json:"terms"`
	Privacy versionResponse `json:"privacy"`
	Consent consentResponse `json:"consent"`
} // @name LegalCurrentResponse

type documentResponse struct {
	Document string `json:"document" enums:"terms,privacy" example:"terms"`
	versionResponse
	Markdown string `json:"markdown" example:"## 1. Quiénes somos…"`
} // @name LegalDocumentResponse

type documentNotFoundResponseDoc struct {
	Error   string `json:"error" example:"legal_document_not_found"`
	Message string `json:"message" example:"Ese documento no existe."`
} // @name LegalDocumentNotFoundResponse

func toVersionResponse(i Info) versionResponse {
	return versionResponse{Version: i.Version, PublishedOn: i.PublishedOn, Draft: i.Draft}
}

// Current handles GET /legal/current.
//
//	@Summary		Versions in force and texts of the acceptance boxes
//	@Description	What is needed to show the three boxes before creating an account (specs/111). Public.
//	@Tags			legal
//	@Produce		json
//	@Success		200	{object}	currentResponse
//	@Router			/legal/current [get]
func (h *Handler) Current(w http.ResponseWriter, r *http.Request) {
	h.responder.WriteJSON(r.Context(), w, http.StatusOK, currentResponse{
		Terms:   toVersionResponse(h.catalog.Info(Terms)),
		Privacy: toVersionResponse(h.catalog.Info(Privacy)),
		Consent: consentResponse{Version: h.catalog.Info(Consent).Version, ConsentTexts: h.catalog.ConsentTexts()},
	}, nil)
}

// Document handles GET /legal/documents/{document}.
//
//	@Summary		The Terms or the privacy notice in force
//	@Description	The Markdown of the version in force, without the title nor the draft block (specs/111). Public.
//	@Tags			legal
//	@Produce		json
//	@Param			document	path		string	true	"Which document"	Enums(terms, privacy)
//	@Success		200			{object}	documentResponse
//	@Failure		404			{object}	documentNotFoundResponseDoc
//	@Router			/legal/documents/{document} [get]
func (h *Handler) Document(w http.ResponseWriter, r *http.Request) {
	name := chi.URLParam(r, "document")
	doc, ok := h.catalog.Document(name)
	if !ok {
		// Unlogged: anyone can ask for any name without a session.
		h.responder.WriteJSONErrorUnlogged(w, http.StatusNotFound, "legal_document_not_found", "Ese documento no existe.")
		return
	}
	h.responder.WriteJSON(r.Context(), w, http.StatusOK, documentResponse{Document: name, versionResponse: toVersionResponse(doc.Info), Markdown: doc.Markdown}, nil)
}

type acceptanceErrorResponseDoc struct {
	Error   string `json:"error" example:"legal_acceptance_incomplete"`
	Message string `json:"message" example:"Marca las tres casillas para continuar."`
} // @name LegalAcceptanceErrorResponse

func accountNotFoundBody() map[string]string {
	return httpx.ErrorBody("account_not_found", "Account not found")
}

// Accept handles POST /accounts/{accountId}/legal-acceptance.
//
//	@Summary		Accept the documents in force
//	@Description	The three boxes and the versions of GET /legal/current (specs/111). Only adds a record; repeating it keeps the
//	@Description	first date. One of the routes an account with the acceptance pending can use.
//	@Tags			legal
//	@Accept			json
//	@Produce		json
//	@Param			accountId	path		string						true	"Account UUID"
//	@Param			payload		body		Acceptance					true	"Boxes and versions"
//	@Success		200			{object}	StateResponse
//	@Failure		400			{object}	acceptanceErrorResponseDoc	"legal_acceptance_required, legal_acceptance_incomplete or validation_error"
//	@Failure		404			{object}	acceptanceErrorResponseDoc	"Malformed account id"
//	@Failure		409			{object}	acceptanceErrorResponseDoc	"legal_version_outdated or account_deletion_pending"
//	@Failure		500			{object}	acceptanceErrorResponseDoc	"Unexpected server error"
//	@Security		ClerkSession
//	@Failure		401	{object}	acceptanceErrorResponseDoc	"No valid Clerk session"
//	@Failure		403	{object}	acceptanceErrorResponseDoc	"The session does not own this resource"
//	@Router			/accounts/{accountId}/legal-acceptance [post]
func (h *Handler) Accept(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, maxAcceptanceBodyBytes)

	id, ok := h.responder.RouteUUID(w, r, "accountId", accountNotFoundBody(), nil)
	if !ok {
		return
	}

	// No body at all is the same as a null one: the object is missing.
	var sent *Acceptance
	if err := json.NewDecoder(r.Body).Decode(&sent); err != nil && !errors.Is(err, io.EOF) {
		h.responder.WriteJSONError(r.Context(), w, http.StatusBadRequest, "validation_error", "Malformed JSON body", &id)
		return
	}
	versions, err := h.catalog.Validate(sent)
	if err != nil {
		h.rejectAcceptance(r.Context(), w, err, id)
		return
	}
	if err := h.repo.Accept(r.Context(), id, versions); err != nil {
		h.responder.WriteJSONError(r.Context(), w, http.StatusInternalServerError, "internal_error", "Could not record the acceptance", &id)
		return
	}
	h.writeState(r.Context(), w, id)
}

// rejectAcceptance answers an error of Validate. Here there is no account to create, so a missing object is told as an
// incomplete request and not with Problem's «update the app» (contracts/api.md).
func (h *Handler) rejectAcceptance(ctx context.Context, w http.ResponseWriter, err error, id uuid.UUID) {
	status, code, message := Problem(err)
	if errors.Is(err, ErrAcceptanceRequired) {
		_, _, message = Problem(ErrAcceptanceIncomplete)
	}
	h.responder.WriteJSONError(ctx, w, status, code, message, &id)
}

func (h *Handler) writeState(ctx context.Context, w http.ResponseWriter, id uuid.UUID) {
	state, err := h.repo.StateOf(ctx, id)
	if err != nil {
		h.responder.WriteJSONError(ctx, w, http.StatusInternalServerError, "internal_error", "Could not read the acceptance", &id)
		return
	}
	h.responder.WriteJSON(ctx, w, http.StatusOK, state.Response(), &id)
}

// CloseNotice handles PUT /accounts/{accountId}/legal-notice.
//
//	@Summary		Close the notice of a minor change
//	@Description	Keeps that the account saw the notice of the versions in force (specs/111). No body. Idempotent.
//	@Tags			legal
//	@Produce		json
//	@Param			accountId	path	string	true	"Account UUID"
//	@Success		204
//	@Failure		404	{object}	acceptanceErrorResponseDoc	"Malformed account id"
//	@Failure		409	{object}	acceptanceErrorResponseDoc	"legal_acceptance_pending or account_deletion_pending"
//	@Failure		500	{object}	acceptanceErrorResponseDoc	"Unexpected server error"
//	@Security		ClerkSession
//	@Failure		401	{object}	acceptanceErrorResponseDoc	"No valid Clerk session"
//	@Failure		403	{object}	acceptanceErrorResponseDoc	"The session does not own this resource"
//	@Router			/accounts/{accountId}/legal-notice [put]
func (h *Handler) CloseNotice(w http.ResponseWriter, r *http.Request) {
	id, ok := h.responder.RouteUUID(w, r, "accountId", accountNotFoundBody(), nil)
	if !ok {
		return
	}
	if err := h.repo.SetNoticeSeen(r.Context(), id); err != nil {
		h.responder.WriteJSONError(r.Context(), w, http.StatusInternalServerError, "internal_error", "Could not save the notice", &id)
		return
	}
	h.responder.WriteNoContent(w)
}
