package consultation

import (
	"context"
	"fmt"

	"github.com/google/uuid"
)

// As-needed medications (specs/095-medicamento-en-caso-de): what the family registered about each time one was given. The
// app records and shows these; it never works out when the next one could be (Principio I).

// addGivenTo fills AsNeeded of every as-needed medication in meds, with one query for all of them: the registered doses,
// the most recent first. A scheduled medication is left alone.
func addGivenTo(ctx context.Context, q rowsQuerier, meds map[uuid.UUID]*Medication) error {
	ids := startAsNeeded(meds)
	if len(ids) == 0 {
		return nil
	}
	rows, err := q.Query(ctx, `
		SELECT g.medication_id, g.id, g.given_at, g.note, g.recorded_by_account_id, a.first_name, g.updated_at
		FROM as_needed_doses g LEFT JOIN accounts a ON a.id = g.recorded_by_account_id
		WHERE g.medication_id = ANY($1) ORDER BY g.medication_id, g.given_at DESC, g.id
	`, ids)
	if err != nil {
		return fmt.Errorf("querying given doses: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var medID uuid.UUID
		var g GivenDose
		if err := rows.Scan(&medID, &g.ID, &g.GivenAt, &g.Note, &g.RecordedBy, &g.RecordedByName, &g.UpdatedAt); err != nil {
			return fmt.Errorf("scanning a given dose: %w", err)
		}
		info := meds[medID].AsNeeded
		info.Doses = append(info.Doses, g)
	}
	if err := rows.Err(); err != nil {
		return fmt.Errorf("iterating given doses: %w", err)
	}
	for _, m := range meds {
		summarize(m.AsNeeded)
	}
	return nil
}

// startAsNeeded gives every as-needed medication an empty registry and returns their ids.
func startAsNeeded(meds map[uuid.UUID]*Medication) []uuid.UUID {
	ids := make([]uuid.UUID, 0)
	for id, m := range meds {
		if m.Kind == KindAsNeeded {
			m.AsNeeded = &AsNeededInfo{Doses: []GivenDose{}}
			ids = append(ids, id)
		}
	}
	return ids
}

// summarize sets the count and the last registered dose (the doses come most recent first); nil is a scheduled medication.
func summarize(info *AsNeededInfo) {
	if info == nil {
		return
	}
	info.Count = len(info.Doses)
	if info.Count > 0 {
		info.Last = &info.Doses[0]
	}
}
