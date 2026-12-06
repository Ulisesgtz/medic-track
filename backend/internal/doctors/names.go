package doctors

import (
	"context"
	"fmt"
	"time"

	"github.com/google/uuid"

	"github.com/Ulisesgtz/medic-track/backend/internal/access"
)

// UnlinkedName is a doctor's name as the family wrote it in consultations that do not link to a doctor of the directory yet.
type UnlinkedName struct {
	Name            string
	Count           int
	LastDate        time.Time
	ConsultationIDs []uuid.UUID
}

// maxNameIDs keeps the ids of one name within what a single `POST` may link.
const maxNameIDs = maxLinkConsultation

// UnlinkedNames lists, for the family whose directory is `ownerID`, the names written in the consultations the actor can see
// (the very level rule of the routes, at least Mark) that have no valid doctor, grouped by the exact trimmed text («Dr Pérez» is
// not «Dr. Perez»: nothing is unified for them), without empty names and without the texts that already are exactly the name
// of a doctor of the directory. Most recent first (specs/099 research R8).
func (r *Repository) UnlinkedNames(ctx context.Context, ownerID, actor uuid.UUID) ([]UnlinkedName, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT btrim(k.doctor_name), count(*), max(k.consult_date), array_agg(k.id ORDER BY k.consult_date DESC, k.created_at DESC, k.id)
		FROM consultations k`+fmt.Sprintf(joinsOfLinked, "k")+`
		WHERE `+DirectoryAccountSQL("k.account_id")+` = $1
		  AND btrim(k.doctor_name) <> ''
		  AND NOT `+ValidLinkSQL("k")+`
		  AND (`+access.ConsultationLevelSQL()+`) >= 1
		  AND NOT EXISTS (SELECT 1 FROM family_doctors fd WHERE fd.account_id = $1 AND btrim(fd.name) = btrim(k.doctor_name))
		GROUP BY btrim(k.doctor_name)
		ORDER BY max(k.consult_date) DESC, btrim(k.doctor_name)`, ownerID, actor)
	if err != nil {
		return nil, fmt.Errorf("listing the unlinked names: %w", err)
	}
	defer rows.Close()
	out := []UnlinkedName{}
	for rows.Next() {
		var n UnlinkedName
		if err := rows.Scan(&n.Name, &n.Count, &n.LastDate, &n.ConsultationIDs); err != nil {
			return nil, fmt.Errorf("scanning an unlinked name: %w", err)
		}
		if len(n.ConsultationIDs) > maxNameIDs {
			n.ConsultationIDs = n.ConsultationIDs[:maxNameIDs]
		}
		out = append(out, n)
	}
	return out, rows.Err()
}
