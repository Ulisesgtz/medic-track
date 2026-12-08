package documents

import (
	"context"
	"fmt"

	"github.com/google/uuid"

	"github.com/Ulisesgtz/medic-track/backend/internal/httpsurl"
	"github.com/Ulisesgtz/medic-track/backend/internal/photos"
)

// readLinks opens the links of a document (D4: they are only in the clear here, for who may read) and works out the real domain
// of each one (D2). Nothing is fetched: the address is only parsed (D5).
func (r *Repository) readLinks(ctx context.Context, q querier, documentID uuid.UUID) ([]Link, error) {
	rows, err := q.Query(ctx, `SELECT id, url_sealed, name FROM document_links WHERE document_id = $1 ORDER BY sort_order`, documentID)
	if err != nil {
		return nil, fmt.Errorf("reading the links: %w", err)
	}
	defer rows.Close()
	out := []Link{}
	for rows.Next() {
		var id uuid.UUID
		var sealed []byte
		var name *string
		if err := rows.Scan(&id, &sealed, &name); err != nil {
			return nil, fmt.Errorf("scanning a link: %w", err)
		}
		link, err := r.openLink(sealed)
		if err != nil {
			return nil, err
		}
		link.ID, link.Name = &id, name
		out = append(out, link)
	}
	return out, rows.Err()
}

func (r *Repository) openLink(sealed []byte) (Link, error) {
	if !r.photos.Enabled() {
		return Link{}, photos.ErrStorageUnavailable
	}
	url, err := r.photos.OpenText(sealed)
	if err != nil {
		return Link{}, photos.ErrStorageUnavailable
	}
	host, err := httpsurl.CheckLink(url)
	if err != nil {
		return Link{}, photos.ErrStorageUnavailable
	}
	return Link{URL: url, Host: host}, nil
}

// sealLinks encrypts every link's address before the transaction opens (no database needed for it).
func (r *Repository) sealLinks(links []Link) ([][]byte, error) {
	if !r.photos.Enabled() {
		return nil, photos.ErrStorageUnavailable
	}
	out := make([][]byte, len(links))
	for i, l := range links {
		sealed, err := r.photos.SealText(l.URL)
		if err != nil {
			return nil, photos.ErrStorageUnavailable
		}
		out[i] = sealed
	}
	return out, nil
}
