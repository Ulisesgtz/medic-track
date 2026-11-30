package consultation

import (
	"github.com/Ulisesgtz/medic-track/backend/internal/imagecheck"
	"github.com/Ulisesgtz/medic-track/backend/internal/photos"
)

// looksLikeImage reports whether the bytes start like an image the app accepts for a prescription photo (specs/037). The signature
// check is shared with the vaccination card's photos (specs/046), in package imagecheck.
func looksLikeImage(b []byte) bool { return imagecheck.LooksLike(b) }

// storedPhoto is the reference columns of a row: all NULL while the photo is in the database.
type storedPhoto struct {
	object, kind *string
	size         *int
}

func (s storedPhoto) ref() *photos.Ref {
	if s.object == nil || s.size == nil || s.kind == nil {
		return nil
	}
	return &photos.Ref{Object: *s.object, Size: *s.size, Type: *s.kind}
}

// photoUnavailableDoc is the 503 of the photo storage, for the API docs (specs/084).
type photoUnavailableDoc = photos.UnavailableDoc
