package migrate

import (
	"context"
	"errors"
	"fmt"
	"strings"

	"github.com/jackc/pgx/v5"
)

// BaselineVersion is the last migration that DEV already had when the applier was introduced (spec 091). A database with
// the application's tables and no registry is recognized as having migrations 0001 to BaselineVersion, if and only if
// every object of baselineObjects exists. Newer migrations are applied normally, so they never go in that list.
const BaselineVersion = 43

// ErrBaselineMismatch means the database looks like the application's but lacks something the baseline migrations make.
var ErrBaselineMismatch = errors.New("la base no coincide con la línea base")

// BaselineMismatchError lists what the baseline check did not find. Nothing was recorded.
type BaselineMismatchError struct{ Missing []baselineObject }

func (e *BaselineMismatchError) Error() string {
	parts := make([]string, len(e.Missing))
	for i, o := range e.Missing {
		parts[i] = o.describe()
	}
	return ErrBaselineMismatch.Error() + ": falta " + strings.Join(parts, ", ")
}

func (e *BaselineMismatchError) Is(target error) bool { return target == ErrBaselineMismatch }

type objectKind int

const (
	kindTable      objectKind = iota // Table
	kindColumn                       // Table.Name
	kindIndex                        // Name, on Table
	kindConstraint                   // Name, on Table; when Lacks is set its definition must not contain it
)

// baselineObject is one thing that migration Version leaves in the schema.
type baselineObject struct {
	Version int
	Kind    objectKind
	Table   string
	Name    string
	Lacks   string
}

// describe reads «lo de la 0029 (tabla x)».
func (o baselineObject) describe() string {
	what := ""
	switch o.Kind {
	case kindTable:
		what = "tabla " + o.Table
	case kindColumn:
		what = "columna " + o.Table + "." + o.Name
	case kindIndex:
		what = "índice " + o.Name
	case kindConstraint:
		what = "restricción " + o.Name + " de " + o.Table
	}
	return fmt.Sprintf("lo de la %04d (%s)", o.Version, what)
}

// probe is the query that answers «does it exist?» and its arguments: $1 the qualified table, $2 the name, $3 the text
// the definition must not contain.
func (o baselineObject) probe() (string, []any) {
	qualified := "public." + o.Table
	switch o.Kind {
	case kindColumn:
		return `SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = $1 AND column_name = $2)`,
			[]any{o.Table, o.Name}
	case kindIndex:
		return `SELECT EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND tablename = $1 AND indexname = $2)`,
			[]any{o.Table, o.Name}
	case kindConstraint:
		return `SELECT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = to_regclass($1) AND conname = $2
			AND ($3::text = '' OR position($3::text IN pg_get_constraintdef(oid)) = 0))`, []any{qualified, o.Name, o.Lacks}
	default:
		return `SELECT to_regclass($1) IS NOT NULL`, []any{qualified}
	}
}

// baselineObjects is one characteristic object per migration 0001..0043, chosen by reading each file. This list is
// frozen: migrations after the baseline are applied normally and are NOT added here.
var baselineObjects = []baselineObject{
	{1, kindTable, "countries", "", ""},                               // 0001 catalog tables (countries, states)
	{2, kindTable, "accounts", "", ""},                                // 0002
	{3, kindTable, "children", "", ""},                                // 0003
	{4, kindConstraint, "accounts", "accounts_first_name_length", ""}, // 0004 only adds CHECK constraints
	{5, kindTable, "error_logs", "", ""},                              // 0005
	{6, kindTable, "consultations", "", ""},                           // 0006
	{7, kindTable, "medications", "", ""},                             // 0007
	{8, kindTable, "doses", "", ""},                                   // 0008
	{9, kindColumn, "accounts", "clerk_user_id", ""},                  // 0009
	{10, kindTable, "disclaimer_acceptances", "", ""},                 // 0010
	{11, kindTable, "reminder_devices", "", ""},                       // 0011
	{12, kindTable, "symptoms", "", ""},                               // 0012 (also consultation_symptoms)
	{13, kindColumn, "medications", "ended_at", ""},                   // 0013
	{14, kindTable, "medication_extensions", "", ""},                  // 0014
	{15, kindIndex, "error_logs", "idx_error_logs_created_at", ""},    // 0015 only indexes
	{16, kindColumn, "consultations", "record_only", ""},              // 0016
	{17, kindTable, "family_members", "", ""},                         // 0017
	{18, kindTable, "dose_reminders", "", ""},                         // 0018
	{19, kindTable, "supplement_routines", "", ""},                    // 0019
	{20, kindTable, "consultation_appointments", "", ""},              // 0020
	{21, kindTable, "personal_routine_notices", "", ""},               // 0021
	{22, kindColumn, "supplement_routines", "kind", ""},               // 0022
	// 0023 only rewrites a CHECK: its shape no longer mentions kind = 'supplement' (0022's version did).
	{23, kindConstraint, "supplement_routines", "supplement_routines_period_shape", "'supplement'"},
	{24, kindTable, "error_digest_runs", "", ""},                     // 0024
	{25, kindTable, "mail_daily_counts", "", ""},                     // 0025
	{26, kindColumn, "consultation_appointments", "doctor_name", ""}, // 0026
	{27, kindTable, "subscriptions", "", ""},                         // 0027
	{28, kindTable, "vaccine_records", "", ""},                       // 0028
	{29, kindTable, "child_device_links", "", ""},                    // 0029
	{30, kindColumn, "consultations", "edited_at", ""},               // 0030
	{31, kindColumn, "consultations", "utc_offset_minutes", ""},      // 0031
	{32, kindColumn, "consultations", "account_id", ""},              // 0032
	{33, kindTable, "medicine_cabinet_items", "", ""},                // 0033
	{34, kindTable, "growth_measurements", "", ""},                   // 0034
	{35, kindColumn, "children", "corrected_at", ""},                 // 0035
	{36, kindTable, "backup_runs", "", ""},                           // 0036
	{37, kindTable, "account_deletions", "", ""},                     // 0037
	{38, kindColumn, "accounts", "first_use_guide_dismissed_at", ""}, // 0038
	{39, kindTable, "child_records", "", ""},                         // 0039
	{40, kindColumn, "children", "hidden_at", ""},                    // 0040
	{41, kindTable, "activity_types", "", ""},                        // 0041
	{42, kindTable, "illness_log_entries", "", ""},                   // 0042
	{43, kindColumn, "consultations", "photo_object", ""},            // 0043
}

// missingBaselineObjects returns the baseline objects the database does not have, in version order.
func missingBaselineObjects(ctx context.Context, q execQuerier) ([]baselineObject, error) {
	var missing []baselineObject
	for _, o := range baselineObjects {
		query, args := o.probe()
		var ok bool
		if err := q.QueryRow(ctx, query, args...).Scan(&ok); err != nil {
			return nil, fmt.Errorf("checking the baseline (migration %04d): %w", o.Version, err)
		}
		if !ok {
			missing = append(missing, o)
		}
	}
	return missing, nil
}

// hasApplicationTables tells a database that already holds the application's schema (accounts) from an empty one.
func hasApplicationTables(ctx context.Context, q execQuerier) (bool, error) {
	var has bool
	if err := q.QueryRow(ctx, `SELECT to_regclass('public.accounts') IS NOT NULL`).Scan(&has); err != nil {
		return false, fmt.Errorf("looking for accounts: %w", err)
	}
	return has, nil
}

// recognizeBaseline runs with the lock held and an empty registry. If the database has the application's tables
// (accounts) it either records migrations 0001..BaselineVersion as baseline — when every characteristic object is
// there — or fails with *BaselineMismatchError having written nothing. It reports whether it recorded them.
func recognizeBaseline(ctx context.Context, conn *pgx.Conn, migs []Migration, opts Options) (bool, error) {
	hasAccounts, err := hasApplicationTables(ctx, conn)
	if err != nil || !hasAccounts {
		return false, err
	}
	missing, err := missingBaselineObjects(ctx, conn)
	if err != nil {
		return false, err
	}
	if len(missing) > 0 {
		return false, &BaselineMismatchError{Missing: missing}
	}
	if err := recordBaseline(ctx, conn, migs); err != nil {
		return false, err
	}
	opts.logf("migraciones: reconocidas 0001–%04d (ya estaban)", BaselineVersion)
	return true, nil
}

// recordBaseline inserts the baseline rows in one transaction (all or none).
func recordBaseline(ctx context.Context, conn *pgx.Conn, migs []Migration) error {
	base, err := baselineMigrations(migs)
	if err != nil {
		return err
	}
	tx, err := conn.Begin(ctx)
	if err != nil {
		return fmt.Errorf("recording the baseline: %w", err)
	}
	for _, m := range base {
		if err := insertRow(ctx, tx, m, howBaseline); err != nil {
			rollback(tx)
			return err
		}
	}
	if err := tx.Commit(ctx); err != nil {
		rollback(tx)
		return fmt.Errorf("recording the baseline: %w", err)
	}
	return nil
}

// baselineMigrations are the files of 0001..BaselineVersion; the registry needs the checksum of every one.
func baselineMigrations(migs []Migration) ([]Migration, error) {
	var base []Migration
	for _, m := range migs {
		if m.Version <= BaselineVersion {
			base = append(base, m)
		}
	}
	if len(base) != BaselineVersion {
		return nil, fmt.Errorf("the baseline needs migrations 0001 to %04d and found %d of them", BaselineVersion, len(base))
	}
	return base, nil
}
