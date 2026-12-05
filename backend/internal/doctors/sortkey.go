package doctors

import (
	"regexp"
	"sort"
	"strings"
)

var (
	// leadingTitle is the «Dr.» or «Dra.» a name may start with: it does not decide where the doctor goes in the list.
	leadingTitle = regexp.MustCompile(`(?i)^dra?\.?\s+`)
	folder       = strings.NewReplacer("á", "a", "é", "e", "í", "i", "ó", "o", "ú", "u", "ü", "u", "ñ", "n")
)

// Fold lower-cases s and drops its Spanish accents (and ñ → n): the same comparison the frontend makes.
func Fold(s string) string { return folder.Replace(strings.ToLower(s)) }

// SortKey is what a name is ordered by: without a leading «Dr.»/«Dra.» and folded. «Dra. Laura Méndez» sorts as «laura mendez».
func SortKey(name string) string {
	return Fold(leadingTitle.ReplaceAllString(strings.TrimSpace(name), ""))
}

// Sort orders the doctors alphabetically by SortKey, then by the whole name and the id, so the order never changes between calls.
func Sort(list []Doctor) {
	sort.SliceStable(list, func(i, j int) bool {
		a, b := list[i], list[j]
		if ka, kb := SortKey(a.Name), SortKey(b.Name); ka != kb {
			return ka < kb
		}
		if a.Name != b.Name {
			return a.Name < b.Name
		}
		return a.ID.String() < b.ID.String()
	})
}
