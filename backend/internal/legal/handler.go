package legal

import (
	"net/http"

	"github.com/go-chi/chi/v5"

	"github.com/Ulisesgtz/medic-track/backend/internal/httpx"
)

// Handler exposes the public reading of the legal texts.
type Handler struct {
	catalog   *Catalog
	responder *httpx.Responder
}

// NewHandler creates a legal Handler over the catalog.
func NewHandler(catalog *Catalog, responder *httpx.Responder) *Handler {
	return &Handler{catalog: catalog, responder: responder}
}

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
