// Package migrations carries the SQL files of the schema inside the binary.
package migrations

import "embed"

// FS is embedded so the API binary carries its own migrations (spec 091).
//
//go:embed *.sql
var FS embed.FS
