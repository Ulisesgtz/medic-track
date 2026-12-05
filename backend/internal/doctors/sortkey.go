package doctors

import (
	"regexp"
	"sort"
	"strings"

	"golang.org/x/text/unicode/norm"
)

var (
	// leadingTitle is the «Dr.» or «Dra.» a name may start with: it does not decide where the doctor goes in the list.
	leadingTitle = regexp.MustCompile(`(?i)^dra?\.?\s+`)
)

// Fold lower-cases s, decomposes it (NFD) and drops the combining marks U+0300–U+036F, so «á», «ñ» and «A» + U+0301 all lose their
// accent: the same comparison the frontend makes (`fold` in sortKey.ts).
func Fold(s string) string {
	return strings.Map(func(r rune) rune {
		if r >= 0x300 && r <= 0x36F {
			return -1
		}
		return r
	}, norm.NFD.String(strings.ToLower(s)))
}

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
