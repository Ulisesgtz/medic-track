// Package migrate applies the SQL migrations of the schema when the API starts (spec 091): it reads them from an fs.FS,
// keeps a registry (schema_migrations), takes an advisory lock so two copies never migrate at once and applies each
// pending migration in a transaction together with its registry row.
package migrate

import (
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"io/fs"
	"regexp"
	"sort"
	"strconv"
	"strings"
)

// manualMarker is the exact first line of a migration the owner applies by hand.
const manualMarker = "-- peditrack:manual"

var fileName = regexp.MustCompile(`^(\d{4})_([a-z0-9_]+)\.sql$`)

// Migration is one SQL file of the schema.
type Migration struct {
	Version  int
	Name     string
	SQL      string // the file as published
	Checksum string // SHA-256 of SQL with \r\n turned into \n
	Manual   bool
}

// Label is the file name without extension, e.g. "0044_add_x".
func (m Migration) Label() string { return fmt.Sprintf("%04d_%s", m.Version, m.Name) }

// Load reads every NNNN_name.sql of the root of fsys in ascending order. Other files are ignored; an .sql with a bad
// name or a repeated number is an error.
func Load(fsys fs.FS) ([]Migration, error) {
	entries, err := fs.ReadDir(fsys, ".")
	if err != nil {
		return nil, fmt.Errorf("reading migrations: %w", err)
	}
	var out []Migration
	seen := map[int]string{}
	for _, e := range entries {
		if e.IsDir() || !strings.HasSuffix(e.Name(), ".sql") {
			continue
		}
		m, err := readOne(fsys, e.Name())
		if err != nil {
			return nil, err
		}
		if prev, dup := seen[m.Version]; dup {
			return nil, fmt.Errorf("migration number %04d is repeated (%s and %s)", m.Version, prev, e.Name())
		}
		seen[m.Version] = e.Name()
		out = append(out, m)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Version < out[j].Version })
	return out, nil
}

func readOne(fsys fs.FS, name string) (Migration, error) {
	parts := fileName.FindStringSubmatch(name)
	if parts == nil {
		return Migration{}, fmt.Errorf("invalid migration file name %q (expected NNNN_name.sql)", name)
	}
	version, _ := strconv.Atoi(parts[1])
	if version == 0 {
		return Migration{}, fmt.Errorf("invalid migration file name %q (numbers start at 0001)", name)
	}
	raw, err := fs.ReadFile(fsys, name)
	if err != nil {
		return Migration{}, fmt.Errorf("reading migration %s: %w", name, err)
	}
	text := string(raw)
	sum := sha256.Sum256([]byte(normalizeNewlines(text)))
	return Migration{
		Version:  version,
		Name:     parts[2],
		SQL:      text,
		Checksum: hex.EncodeToString(sum[:]),
		Manual:   firstLine(text) == manualMarker,
	}, nil
}

func normalizeNewlines(s string) string { return strings.ReplaceAll(s, "\r\n", "\n") }

func firstLine(s string) string {
	line, _, _ := strings.Cut(normalizeNewlines(s), "\n")
	return line
}

// executableSQL is the SQL to run inside the applier's own transaction: the lines that are exactly BEGIN; or COMMIT;
// (only migration 0032 has them) would close that transaction before the registry row is written.
func executableSQL(sql string) string {
	lines := strings.Split(sql, "\n") // line endings stay as they are: a $$ body is stored byte for byte
	kept := lines[:0]
	for _, l := range lines {
		if t := strings.TrimSpace(l); t == "BEGIN;" || t == "COMMIT;" {
			continue
		}
		kept = append(kept, l)
	}
	return strings.Join(kept, "\n")
}
