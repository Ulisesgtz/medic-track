package consultation

import (
	"context"
	"fmt"
	"sort"
	"time"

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

// AsNeededItem is one «en caso de» medication in use, as the block of a child or a person lists it: where it comes from and
// what was registered about it.
type AsNeededItem struct {
	MedicationID     uuid.UUID
	ConsultationID   uuid.UUID
	DoctorName       string
	ConsultationDate time.Time
	Name             string
	Indication       string
	Last             *GivenDose
	Count            int
}

// asNeededScope is the part of the query that says whose medications are listed: a child's, or a person's own (no child).
const (
	asNeededOfChild  = `c.child_id = $1`
	asNeededOfPerson = `c.child_id IS NULL AND c.account_id = $1`
)

// AsNeededForChild lists the child's «en caso de» medications still in use, of consultations that keep registrations.
func (r *Repository) AsNeededForChild(ctx context.Context, childID uuid.UUID) ([]AsNeededItem, error) {
	return r.asNeededWhere(ctx, asNeededOfChild, childID)
}

// AsNeededForPerson lists the person's own «en caso de» medications; never a child's (an own consultation has no child).
func (r *Repository) AsNeededForPerson(ctx context.Context, accountID uuid.UUID) ([]AsNeededItem, error) {
	return r.asNeededWhere(ctx, asNeededOfPerson, accountID)
}

// asNeededWhere reads the medications that are as needed, not ended and not of a record-only consultation, within the scope.
func (r *Repository) asNeededWhere(ctx context.Context, scope string, subject uuid.UUID) ([]AsNeededItem, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT m.id, c.id, c.doctor_name, c.consult_date, m.name, m.indication
		FROM medications m JOIN consultations c ON c.id = m.consultation_id
		WHERE m.kind = 'as_needed' AND m.ended_at IS NULL AND NOT c.record_only AND `+scope+`
		ORDER BY c.consult_date DESC, c.created_at, m.created_at, m.id
	`, subject)
	if err != nil {
		return nil, fmt.Errorf("querying the as-needed medications: %w", err)
	}
	defer rows.Close()
	items := []AsNeededItem{}
	meds := map[uuid.UUID]*Medication{}
	for rows.Next() {
		var it AsNeededItem
		var indication *string
		if err := rows.Scan(&it.MedicationID, &it.ConsultationID, &it.DoctorName, &it.ConsultationDate, &it.Name, &indication); err != nil {
			return nil, fmt.Errorf("scanning an as-needed medication: %w", err)
		}
		if indication != nil {
			it.Indication = *indication
		}
		items = append(items, it)
		meds[it.MedicationID] = &Medication{Kind: KindAsNeeded}
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterating the as-needed medications: %w", err)
	}
	rows.Close()
	if err := addGivenTo(ctx, r.pool, meds); err != nil {
		return nil, err
	}
	for i := range items {
		info := meds[items[i].MedicationID].AsNeeded
		items[i].Count, items[i].Last = info.Count, info.Last
	}
	sortByLastGiven(items)
	return items, nil
}

// sortByLastGiven puts the most recently given first and the ones never given last; the order the query gave breaks ties.
func sortByLastGiven(items []AsNeededItem) {
	sort.SliceStable(items, func(i, j int) bool {
		a, b := items[i].Last, items[j].Last
		if a == nil || b == nil {
			return a != nil && b == nil
		}
		return a.GivenAt.After(b.GivenAt)
	})
}
