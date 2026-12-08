package documents

import (
	"bytes"

	"github.com/Ulisesgtz/medic-track/backend/internal/imagecheck"
)

var pdfSignature = []byte("%PDF-")

// DetectKind decides what an uploaded file is by its first bytes, never by its name or the type the browser said (D8): a JPEG,
// PNG or WebP photo (what the app can show) or a PDF. intent is what the app says it uploads ("photo" or "pdf") and must match.
// The signature is checked before the size, so a fake PDF is «not allowed» whatever its size.
func DetectKind(data []byte, intent string) (string, error) {
	if len(data) == 0 {
		return "", ErrFileRequired
	}
	switch intent {
	case IntentPDF:
		if !bytes.HasPrefix(data, pdfSignature) {
			return "", ErrFileNotAllowed
		}
		return kindIfWithin(KindPDF, data, MaxPDFBytes)
	case IntentPhoto:
		kind := imagecheck.Kind(data)
		if kind != KindJPEG && kind != KindPNG && kind != KindWebP {
			return "", ErrFileNotAllowed
		}
		return kindIfWithin(kind, data, MaxPhotoBytes)
	}
	return "", ErrFileNotAllowed
}

func kindIfWithin(kind string, data []byte, max int) (string, error) {
	if len(data) > max {
		return "", ErrFileTooLarge
	}
	return kind, nil
}
