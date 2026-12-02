package migrate

import (
	"context"
	"errors"
	"fmt"
	"io/fs"
	"sort"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

// The state of one migration, as Status reports it.
const (
	StateExecuted      = "executed"       // the applier ran it
	StateBaseline      = "baseline"       // it was already there (recorded, or about to be recognized)
	StatePending       = "pending"        // no registry row yet
	StatePendingManual = "pending manual" // no registry row and marked -- peditrack:manual
	StateChanged       = "changed"        // its file is not the one that was applied
	StateNewer         = "newer"          // the registry has it, this code has no file for it
)

// Line is one migration in a Report. AppliedAt is zero when it has not happened yet.
type Line struct {
	Version   int
	Name      string
	State     string
	AppliedAt time.Time
}

// Report is what Status found. It reads and changes nothing.
type Report struct {
	Lines   []Line
	Pending int // migrations the next start would apply (the baseline ones are not among them)
	// WouldBaseline: no registry yet, the application's tables exist and every baseline object is there, so the next
	// start records 0001..BaselineVersion without running them.
	WouldBaseline bool
	// BaselineMissing, in Spanish, is what the baseline check did not find (the next start would refuse).
	BaselineMissing []string

	missing []baselineObject // the same, for the error RequireCurrent returns
}

// HasProblem is true when the next start would refuse: an incomplete baseline or a migration whose file changed.
func (r Report) HasProblem() bool {
	if len(r.BaselineMissing) > 0 {
		return true
	}
	for _, l := range r.Lines {
		if l.State == StateChanged {
			return true
		}
	}
	return false
}

// Status compares the files with the registry without creating or writing anything (not even schema_migrations).
func Status(ctx context.Context, pool *pgxpool.Pool, fsys fs.FS) (Report, error) {
	migs, err := Load(fsys)
	if err != nil {
		return Report{}, err
	}
	applied, err := readRegistry(ctx, pool)
	if err != nil {
		return Report{}, err
	}
	var rep Report
	if len(applied) == 0 {
		if rep.WouldBaseline, rep.missing, err = probeBaseline(ctx, pool, migs); err != nil {
			return Report{}, err
		}
		for _, o := range rep.missing {
			rep.BaselineMissing = append(rep.BaselineMissing, o.describe())
		}
	}
	rep.Lines = buildLines(migs, applied, rep.WouldBaseline)
	for _, l := range rep.Lines {
		if l.State == StatePending || l.State == StatePendingManual {
			rep.Pending++
		}
	}
	return rep, nil
}

// probeBaseline asks the question recognizeBaseline answers, but only asks.
func probeBaseline(ctx context.Context, q execQuerier, migs []Migration) (would bool, missing []baselineObject, err error) {
	has, err := hasApplicationTables(ctx, q)
	if err != nil || !has {
		return false, nil, err
	}
	missing, err = missingBaselineObjects(ctx, q)
	if err != nil {
		return false, nil, err
	}
	if len(missing) > 0 {
		return false, missing, nil
	}
	if _, err := baselineMigrations(migs); err != nil {
		return false, nil, err
	}
	return true, nil, nil
}

// buildLines is every file plus every registry version without a file, by version.
func buildLines(migs []Migration, applied map[int]Applied, wouldBaseline bool) []Line {
	lines := make([]Line, 0, len(migs)+len(applied))
	known := make(map[int]bool, len(migs))
	for _, m := range migs {
		known[m.Version] = true
		lines = append(lines, lineFor(m, applied, wouldBaseline))
	}
	for v, a := range applied {
		if !known[v] {
			lines = append(lines, Line{Version: v, Name: a.Name, State: StateNewer, AppliedAt: a.AppliedAt})
		}
	}
	sort.Slice(lines, func(i, j int) bool { return lines[i].Version < lines[j].Version })
	return lines
}

func lineFor(m Migration, applied map[int]Applied, wouldBaseline bool) Line {
	line := Line{Version: m.Version, Name: m.Name}
	a, ok := applied[m.Version]
	switch {
	case ok && a.Checksum != m.Checksum:
		line.State, line.AppliedAt = StateChanged, a.AppliedAt
	case ok:
		line.State, line.AppliedAt = a.How, a.AppliedAt
	case wouldBaseline && m.Version <= BaselineVersion:
		line.State = StateBaseline
	case m.Manual:
		line.State = StatePendingManual
	default:
		line.State = StatePending
	}
	return line
}

// ErrNotCurrent means the database lacks a migration the code has.
var ErrNotCurrent = errors.New("the database is missing a migration")

// NotCurrentError names the first migration the database lacks.
type NotCurrentError struct {
	Version int
	Manual  bool
}

func (e *NotCurrentError) Error() string {
	howTo := "despliega el API o corre go run ./cmd/migrate apply"
	if e.Manual {
		howTo = "es manual: corre go run ./cmd/migrate apply --include-manual"
	}
	return fmt.Sprintf("a la base le falta la %04d: %s", e.Version, howTo)
}

func (e *NotCurrentError) Is(target error) bool { return target == ErrNotCurrent }

// RequireCurrent is for the maintenance commands (cmd/photos, cmd/accounts): they read and write tables the newest
// migrations may have changed, so they refuse to run on a database that lacks any of them. A database that would be
// recognized as the baseline counts as current. It writes nothing.
func RequireCurrent(ctx context.Context, pool *pgxpool.Pool, fsys fs.FS) error {
	rep, err := Status(ctx, pool, fsys)
	if err != nil {
		return err
	}
	if len(rep.missing) > 0 {
		return &BaselineMismatchError{Missing: rep.missing}
	}
	for _, l := range rep.Lines {
		if l.State == StatePending || l.State == StatePendingManual {
			return &NotCurrentError{Version: l.Version, Manual: l.State == StatePendingManual}
		}
	}
	return nil
}
