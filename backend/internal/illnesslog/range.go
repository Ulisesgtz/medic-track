package illnesslog

import (
	"context"
	"fmt"
	"time"
)

// Range is every entry of the subject whose local day (the instant read in the offset of who wrote it) falls between From and To,
// both days included, newest first, with the same data as the list. A nil bound is open. It is read in one go, in three queries,
// for the history's PDF; the subject keeps at most MaxPerSubject entries, so it is bounded. `CanEdit` is left false: a document
// has no actions.
func (r *Repository) Range(ctx context.Context, s Subject, from, to *time.Time) ([]Entry, error) {
	where, arg := subjectWhere(s, 1)
	args := []any{arg}
	const local = `((e.recorded_at AT TIME ZONE 'UTC') + make_interval(mins => e.utc_offset_minutes))::date`
	if from != nil {
		args = append(args, from.Format("2006-01-02"))
		where += fmt.Sprintf(" AND %s >= $%d::date", local, len(args))
	}
	if to != nil {
		args = append(args, to.Format("2006-01-02"))
		where += fmt.Sprintf(" AND %s <= $%d::date", local, len(args))
	}
	rows, err := r.pool.Query(ctx, entrySelect+` WHERE `+where+` ORDER BY e.recorded_at DESC, e.id DESC LIMIT `+fmt.Sprint(MaxPerSubject), args...)
	if err != nil {
		return nil, fmt.Errorf("reading the entries of the period: %w", err)
	}
	entries := []Entry{}
	for rows.Next() {
		e, err := scanEntry(rows)
		if err != nil {
			rows.Close()
			return nil, fmt.Errorf("scanning an entry: %w", err)
		}
		entries = append(entries, e)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("reading the entries of the period: %w", err)
	}
	if err := loadSymptoms(ctx, r.pool, entries); err != nil {
		return nil, err
	}
	return entries, nil
}
