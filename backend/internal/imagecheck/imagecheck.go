// Package imagecheck recognises an image by its first bytes (its signature). It keeps arbitrary files from being stored as «photos»
// (specs/037 for the prescription photo, specs/046 for the photos of the vaccination card). It reads only the signature: it does not
// decode or re-encode anything.
package imagecheck

import "bytes"

// LooksLike reports whether the bytes start like an image the app accepts: JPEG, PNG, GIF, WebP or HEIC/HEIF (what an iPhone can
// produce).
func LooksLike(b []byte) bool { return Kind(b) != "" }

// Kind names the format of an accepted image by its signature: "jpeg", "png", "gif", "webp" or "heic"; empty when it is none.
func Kind(b []byte) string {
	switch {
	case bytes.HasPrefix(b, []byte{0xff, 0xd8, 0xff}):
		return "jpeg"
	case bytes.HasPrefix(b, []byte{0x89, 'P', 'N', 'G', '\r', '\n', 0x1a, '\n'}):
		return "png"
	case bytes.HasPrefix(b, []byte("GIF87a")) || bytes.HasPrefix(b, []byte("GIF89a")):
		return "gif"
	case len(b) >= 12 && bytes.Equal(b[0:4], []byte("RIFF")) && bytes.Equal(b[8:12], []byte("WEBP")):
		return "webp"
	case len(b) >= 12 && bytes.Equal(b[4:8], []byte("ftyp")) && isHeifBrand(b[8:12]):
		return "heic"
	}
	return ""
}

func isHeifBrand(brand []byte) bool {
	for _, known := range []string{"heic", "heix", "hevc", "hevx", "heim", "heis", "mif1", "msf1"} {
		if string(brand) == known {
			return true
		}
	}
	return false
}
