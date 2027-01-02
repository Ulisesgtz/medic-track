package supplement

import "time"

// SetNow fixes the repository's clock, to read a routine as it will be days from now.
func SetNow(r *Repository, now func() time.Time) { r.now = now }

// SetServiceNow fixes the service's clock.
func SetServiceNow(s *Service, now func() time.Time) { s.now = now }

// ListStatements are the statements of the two lists of routines, to look at their plans (specs/115).
func ListStatements() (byChild, byAccount string) { return listSQL(byChildWhere), listSQL(byAccountWhere) }
