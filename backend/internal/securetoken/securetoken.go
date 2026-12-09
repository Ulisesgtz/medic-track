// Package securetoken makes and checks the secrets that travel in a link or a credential (specs 047 and 105): 32 random bytes,
// URL-safe, of which only the SHA-256 is ever stored. It is shared by the child's own phone (childdevice) and the doctor's link
// (doctorlink) so that there is one way to make a secret and one way to read one.
package securetoken

import (
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"fmt"
)

// tokenBytes is the size of a secret: 256 random bits.
const tokenBytes = 32

// NewToken makes a secret: 32 random bytes, URL-safe, and its SHA-256. Only the hash is stored; the secret is returned once and
// never logged. A link's token travels in the fragment of the link and, to use it, in a request body — never in an address.
func NewToken() (token string, hash []byte, err error) {
	raw := make([]byte, tokenBytes)
	if _, err := rand.Read(raw); err != nil {
		return "", nil, fmt.Errorf("generating a secret: %w", err)
	}
	token = base64.RawURLEncoding.EncodeToString(raw)
	return token, Hash(token), nil
}

// Hash is the SHA-256 of a secret, what the database keeps.
func Hash(token string) []byte {
	sum := sha256.Sum256([]byte(token))
	return sum[:]
}

// ParseToken is the hash of a secret that has the shape of one (base64url of 32 bytes). Anything else is not a secret this service
// ever made, so it is answered as unknown without touching the database.
func ParseToken(s string) ([]byte, bool) {
	raw, err := base64.RawURLEncoding.DecodeString(s)
	if err != nil || len(raw) != tokenBytes {
		return nil, false
	}
	return Hash(s), true
}
