package documents_test

import (
	"bytes"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/internal/documents"
)

func pdf(size int) []byte {
	return append([]byte("%PDF-1.7\n"), bytes.Repeat([]byte{'x'}, size-9)...)
}

func photo(sig []byte, size int) []byte {
	return append(append([]byte{}, sig...), bytes.Repeat([]byte{'x'}, size-len(sig))...)
}

func TestDetectKind_AcceptsWhatItsSignatureSays(t *testing.T) {
	jpeg := []byte{0xff, 0xd8, 0xff, 0xe0}
	png := []byte{0x89, 'P', 'N', 'G', '\r', '\n', 0x1a, '\n'}
	webp := append([]byte("RIFF\x00\x00\x00\x00"), []byte("WEBP")...)
	for name, tc := range map[string]struct {
		data   []byte
		intent string
		want   string
	}{
		"jpeg":                     {photo(jpeg, 100), "photo", "jpeg"},
		"png":                      {photo(png, 100), "photo", "png"},
		"webp":                     {photo(webp, 100), "photo", "webp"},
		"pdf":                      {pdf(100), "pdf", "pdf"},
		"a pdf of exactly 10 MiB":  {pdf(documents.MaxPDFBytes), "pdf", "pdf"},
		"a photo of exactly 8 MiB": {photo(jpeg, documents.MaxPhotoBytes), "photo", "jpeg"},
	} {
		kind, err := documents.DetectKind(tc.data, tc.intent)
		require.NoError(t, err, name)
		require.Equal(t, tc.want, kind, name)
	}
}

func TestDetectKind_RefusesWhatItIsNot(t *testing.T) {
	jpeg := []byte{0xff, 0xd8, 0xff, 0xe0}
	gif := []byte("GIF89a....")
	heic := append([]byte{0, 0, 0, 24}, []byte("ftypheic")...)
	for name, tc := range map[string]struct {
		data   []byte
		intent string
		err    error
	}{
		"html named pdf":        {[]byte("<html><script>alert(1)</script></html>"), "pdf", documents.ErrFileNotAllowed},
		"html as a photo":       {[]byte("<html>"), "photo", documents.ErrFileNotAllowed},
		"gif is not accepted":   {gif, "photo", documents.ErrFileNotAllowed},
		"heic is not accepted":  {heic, "photo", documents.ErrFileNotAllowed},
		"a pdf sent as a photo": {pdf(100), "photo", documents.ErrFileNotAllowed},
		"a photo sent as a pdf": {photo(jpeg, 100), "pdf", documents.ErrFileNotAllowed},
		"unknown intent":        {pdf(100), "video", documents.ErrFileNotAllowed},
		"empty":                 {nil, "pdf", documents.ErrFileRequired},
		"pdf over 10 MiB":       {pdf(documents.MaxPDFBytes + 1), "pdf", documents.ErrFileTooLarge},
		"photo over 8 MiB":      {photo(jpeg, documents.MaxPhotoBytes+1), "photo", documents.ErrFileTooLarge},
	} {
		_, err := documents.DetectKind(tc.data, tc.intent)
		require.ErrorIs(t, err, tc.err, name)
	}
}

func TestDetectKind_AFakeSignatureBeatsTheSizeError(t *testing.T) {
	big := append([]byte("<html>"), bytes.Repeat([]byte{'x'}, documents.MaxPDFBytes+10)...)
	_, err := documents.DetectKind(big, "pdf")
	require.ErrorIs(t, err, documents.ErrFileNotAllowed)
}
