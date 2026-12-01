// Package photos keeps the photos of the prescriptions, the vaccination card and the medicine cabinet out of the database
// (specs/084-fotos-cifradas-r2): each one is encrypted with age for a key of the server and stored as an opaque object in a bucket
// of Cloudflare R2; the database keeps only its reference. Nothing here names an account, a child or a thing about health: an
// object is `p/<uuid>`, and the messages are fixed.
package photos

import (
	"bytes"
	"fmt"
	"io"
	"strings"

	"filippo.io/age"
)

// Seal encrypts plain for recipient. age authenticates the content: a sealed photo that was altered fails to open.
func Seal(plain []byte, recipient age.Recipient) ([]byte, error) {
	var out bytes.Buffer
	w, err := age.Encrypt(&out, recipient)
	if err != nil {
		return nil, fmt.Errorf("encrypting a photo")
	}
	if _, err := w.Write(plain); err != nil {
		return nil, fmt.Errorf("encrypting a photo")
	}
	if err := w.Close(); err != nil {
		return nil, fmt.Errorf("encrypting a photo")
	}
	return out.Bytes(), nil
}

// Open decrypts a sealed photo with the first identity that fits. Altered or foreign content fails.
func Open(sealed []byte, ids []age.Identity) ([]byte, error) {
	r, err := age.Decrypt(bytes.NewReader(sealed), ids...)
	if err != nil {
		return nil, fmt.Errorf("decrypting a photo")
	}
	plain, err := io.ReadAll(r)
	if err != nil {
		return nil, fmt.Errorf("decrypting a photo")
	}
	return plain, nil
}

// ParseIdentities reads the identities of PHOTO_AGE_IDENTITIES (AGE-SECRET-KEY-1…, separated by commas). The first one encrypts
// what is new; all of them open. The error never repeats a key.
func ParseIdentities(s string) ([]*age.X25519Identity, error) {
	var ids []*age.X25519Identity
	for _, part := range strings.Split(s, ",") {
		part = strings.TrimSpace(part)
		if part == "" {
			continue
		}
		id, err := age.ParseX25519Identity(part)
		if err != nil {
			return nil, fmt.Errorf("reading a photo key: invalid")
		}
		ids = append(ids, id)
	}
	if len(ids) == 0 {
		return nil, fmt.Errorf("reading a photo key: there is none")
	}
	return ids, nil
}
