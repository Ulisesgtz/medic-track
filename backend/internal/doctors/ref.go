package doctors

import (
	"context"
	"fmt"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// RowsQuerier is a pool or a transaction that can read several rows.
type RowsQuerier interface {
	Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error)
}

// LoadRefs reads, in one query, what a consultation or an appointment shows of each doctor id: the specialty and the first
// phone. The ids must already be valid links (ValidLinkSQL, or ValidDoctorForAccount when written); this does not check them.
func LoadRefs(ctx context.Context, q RowsQuerier, ids []uuid.UUID) (map[uuid.UUID]Ref, error) {
	out := make(map[uuid.UUID]Ref, len(ids))
	if len(ids) == 0 {
		return out, nil
	}
	rows, err := q.Query(ctx, `SELECT id, COALESCE(specialty, ''), COALESCE(phone1, '') FROM family_doctors WHERE id = ANY($1)`, ids)
	if err != nil {
		return nil, fmt.Errorf("reading the doctors of the rows: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var r Ref
		if err := rows.Scan(&r.ID, &r.Specialty, &r.Phone); err != nil {
			return nil, fmt.Errorf("scanning a doctor reference: %w", err)
		}
		out[r.ID] = r
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("reading the doctor references: %w", err)
	}
	return out, nil
}

// RefResponse is the doctor of a consultation or an appointment, only when its link is valid.
type RefResponse struct {
	ID        string  `json:"id" example:"a1b2c3d4-0000-0000-0000-000000000000"`
	Specialty *string `json:"specialty" example:"Pediatra"`
	Phone     *string `json:"phone" example:"33 1234 5678"`
} // @name DoctorRef

// NewRefResponse is the JSON of a reference, nil (null) when there is none.
func NewRefResponse(r *Ref) *RefResponse {
	if r == nil {
		return nil
	}
	return &RefResponse{ID: r.ID.String(), Specialty: nullable(r.Specialty), Phone: nullable(r.Phone)}
}

// ParseID reads the `doctorId` of a request: nil when it is absent, null or not a UUID (a link that is not valid is saved as
// no link, never as an error).
func ParseID(s *string) *uuid.UUID {
	if s == nil {
		return nil
	}
	id, err := uuid.Parse(*s)
	if err != nil {
		return nil
	}
	return &id
}

// ValidOrNil is the doctor to save: the one asked for if it belongs to the account's directory, otherwise nil. It runs on the
// same transaction as the write.
func ValidOrNil(ctx context.Context, q Querier, asked *uuid.UUID, accountID uuid.UUID) (*uuid.UUID, error) {
	if asked == nil {
		return nil, nil
	}
	ok, err := ValidDoctorForAccount(ctx, q, *asked, accountID)
	if err != nil || !ok {
		return nil, err
	}
	return asked, nil
}
