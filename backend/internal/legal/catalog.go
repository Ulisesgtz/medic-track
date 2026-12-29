// Package legal owns the versions of the Terms, the privacy notice and the texts of the acceptance boxes, and who accepted
// which (specs/111-aceptacion-documentos-legales). The texts travel inside the binary: what a person reads, what they accept
// and what is kept are always the same version. It imports neither account nor server.
package legal

import (
	"crypto/sha256"
	"embed"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io/fs"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"
	"unicode/utf8"
)

// The names of the three lists. Terms and Privacy are also the documents a person can read.
const (
	Terms   = "terms"
	Privacy = "privacy"
	Consent = "consent"
)

var lists = []string{Terms, Privacy, Consent}

// maxSummary is the longest summary of a change, in characters.
const maxSummary = 300

//go:embed texts
var embedded embed.FS

// entry is one published version of one list, as written in versions.json.
type entry struct {
	Version  string `json:"version"`
	Draft    bool   `json:"draft"`
	Material bool   `json:"material"`
	Summary  string `json:"summary"`
	SHA256   string `json:"sha256"`
}

// Versions is one version of each of the three texts.
type Versions struct {
	Terms   string
	Privacy string
	Consent string
}

func (v Versions) of(list string) string {
	switch list {
	case Terms:
		return v.Terms
	case Privacy:
		return v.Privacy
	}
	return v.Consent
}

// Complete says whether the three versions are named.
func (v Versions) Complete() bool {
	return v.Terms != "" && v.Privacy != "" && v.Consent != ""
}

// Info is what is told about a current version.
type Info struct {
	Version     string
	PublishedOn string
	Draft       bool
}

// Document is the current text of a document a person can read.
type Document struct {
	Info
	Markdown string
}

// ConsentTexts are the texts of the three acceptance boxes.
type ConsentTexts struct {
	Documents   string `json:"documents"`
	HealthData  string `json:"healthData"`
	Declaration string `json:"declaration"`
}

// Change is a version published after what somebody accepted.
type Change struct {
	Document string
	Version  string
	Material bool
	Summary  string
}

// Catalog is the loaded and validated set of versions.
type Catalog struct {
	entries   map[string][]entry
	documents map[string]string
	consent   ConsentTexts
}

var loadEmbedded = sync.OnceValues(func() (*Catalog, error) {
	texts, err := fs.Sub(embedded, "texts")
	if err != nil {
		return nil, err
	}
	return Load(texts)
})

// LoadEmbedded is the catalog that travels in the binary.
func LoadEmbedded() (*Catalog, error) { return loadEmbedded() }

// Embedded is LoadEmbedded for wiring that cannot return an error. A broken catalog never reaches it: cmd/api loads it first
// and the tests of this package fail.
func Embedded() *Catalog {
	c, err := LoadEmbedded()
	if err != nil {
		panic(err)
	}
	return c
}

// Load reads versions.json and the file of every version from fsys, and rejects a catalog that breaks a rule of
// data-model.md, «Versiones».
func Load(fsys fs.FS) (*Catalog, error) {
	raw, err := fs.ReadFile(fsys, "versions.json")
	if err != nil {
		return nil, fmt.Errorf("versions.json: %w", err)
	}
	c := &Catalog{documents: map[string]string{}}
	if err := json.Unmarshal(raw, &c.entries); err != nil {
		return nil, fmt.Errorf("versions.json: %w", err)
	}
	for _, list := range lists {
		if err := c.loadList(fsys, list); err != nil {
			return nil, fmt.Errorf("%s: %w", list, err)
		}
	}
	return c, nil
}

// loadList validates one list and keeps the text of its last version.
func (c *Catalog) loadList(fsys fs.FS, list string) error {
	entries := c.entries[list]
	if len(entries) == 0 {
		return fmt.Errorf("has no versions")
	}
	for i, e := range entries {
		if err := checkEntry(entries, i); err != nil {
			return fmt.Errorf("version %q: %w", e.Version, err)
		}
		if err := c.loadFile(fsys, list, e); err != nil {
			return fmt.Errorf("version %q: %w", e.Version, err)
		}
	}
	return nil
}

var versionPattern = regexp.MustCompile(`^(\d{4}-\d{2}-\d{2})(?:-([2-9]|[1-9]\d+))?$`)

// orderKey splits an identifier in the day and the number of that day (1 without a suffix).
func orderKey(version string) (day string, n int, ok bool) {
	m := versionPattern.FindStringSubmatch(version)
	if m == nil {
		return "", 0, false
	}
	if _, err := time.Parse(time.DateOnly, m[1]); err != nil {
		return "", 0, false
	}
	n = 1
	if m[2] != "" {
		n, _ = strconv.Atoi(m[2])
	}
	return m[1], n, true
}

func after(version, previous string) bool {
	day, n, _ := orderKey(version)
	prevDay, prevN, _ := orderKey(previous)
	return day > prevDay || (day == prevDay && n > prevN)
}

// checkEntry checks what versions.json says about the version at i.
func checkEntry(entries []entry, i int) error {
	e := entries[i]
	if _, _, ok := orderKey(e.Version); !ok {
		return fmt.Errorf("must be AAAA-MM-DD with an optional -2, -3…")
	}
	if i == 0 {
		if !e.Material {
			return fmt.Errorf("the first version is always material")
		}
	} else {
		if !after(e.Version, entries[i-1].Version) {
			return fmt.Errorf("is repeated or out of order")
		}
		if n := utf8.RuneCountInString(strings.TrimSpace(e.Summary)); n == 0 || n > maxSummary {
			return fmt.Errorf("needs a summary of up to %d characters", maxSummary)
		}
	}
	if e.Draft && i != len(entries)-1 {
		return fmt.Errorf("only the last version may be a draft")
	}
	return nil
}

// loadFile reads the file of a version, checks a final one and keeps its content (the last one of the list wins).
func (c *Catalog) loadFile(fsys fs.FS, list string, e entry) error {
	name := list + "/" + e.Version + ".md"
	if list == Consent {
		name = list + "/" + e.Version + ".json"
	}
	raw, err := fs.ReadFile(fsys, name)
	if err != nil {
		return fmt.Errorf("%s: %w", name, err)
	}
	text := normalize(string(raw))
	if !e.Draft {
		sum := sha256.Sum256([]byte(text))
		if !strings.EqualFold(e.SHA256, hex.EncodeToString(sum[:])) {
			return fmt.Errorf("%s: a final version needs its sha256 and the file must match it", name)
		}
	}
	published, err := c.keep(list, text)
	if err != nil {
		return fmt.Errorf("%s: %w", name, err)
	}
	if !e.Draft && slices.ContainsFunc(published, hasBrackets) {
		return fmt.Errorf("%s: a final version cannot have text between brackets", name)
	}
	return nil
}

// keep remembers the content of a file and returns the texts a person reads from it.
func (c *Catalog) keep(list, text string) ([]string, error) {
	if list != Consent {
		c.documents[list] = StripDocument(text)
		return []string{c.documents[list]}, nil
	}
	var boxes ConsentTexts
	if err := json.Unmarshal([]byte(text), &boxes); err != nil {
		return nil, err
	}
	texts := []string{boxes.Documents, boxes.HealthData, boxes.Declaration}
	if slices.Contains(texts, "") {
		return nil, fmt.Errorf("needs the three texts")
	}
	c.consent = boxes
	return texts, nil
}

var markdownLink = regexp.MustCompile(`\[[^\]]*\]\([^)]*\)`)

// hasBrackets says whether a text still has a blank for the owner: a «[…]» that is not a link.
func hasBrackets(text string) bool {
	return strings.Contains(markdownLink.ReplaceAllString(text, ""), "[")
}

func normalize(text string) string { return strings.ReplaceAll(text, "\r\n", "\n") }

// StripDocument is what of a document is served and compared: without the title, the draft block at the start and the
// «Última actualización» line, the same as the public site, and with Unix line endings.
func StripDocument(markdown string) string {
	var kept []string
	titled, started := false, false
	for _, line := range strings.Split(normalize(markdown), "\n") {
		switch {
		case !titled && strings.HasPrefix(line, "# "):
			titled = true
		case !started && (strings.TrimSpace(line) == "" || strings.HasPrefix(line, ">")):
		case strings.HasPrefix(line, "**Última actualización"):
		default:
			started = true
			kept = append(kept, line)
		}
	}
	return strings.TrimRight(strings.Join(kept, "\n"), "\n") + "\n"
}

func (c *Catalog) last(list string) entry {
	entries := c.entries[list]
	return entries[len(entries)-1]
}

// Current is the version in force of each text.
func (c *Catalog) Current() Versions {
	return Versions{Terms: c.last(Terms).Version, Privacy: c.last(Privacy).Version, Consent: c.last(Consent).Version}
}

// Info describes the version in force of a list.
func (c *Catalog) Info(list string) Info {
	e := c.last(list)
	return Info{Version: e.Version, PublishedOn: e.Version[:len(time.DateOnly)], Draft: e.Draft}
}

// Document is the version in force of Terms or Privacy.
func (c *Catalog) Document(name string) (Document, bool) {
	markdown, ok := c.documents[name]
	if !ok {
		return Document{}, false
	}
	return Document{Info: c.Info(name), Markdown: markdown}, true
}

// ConsentTexts are the boxes in force.
func (c *Catalog) ConsentTexts() ConsentTexts { return c.consent }

// Drafts names the lists whose version in force is a draft.
func (c *Catalog) Drafts() []string {
	var drafts []string
	for _, list := range lists {
		if c.last(list).Draft {
			drafts = append(drafts, list)
		}
	}
	return drafts
}

// index is the position of a version in its list, -1 if it is not listed.
func (c *Catalog) index(list, version string) int {
	return slices.IndexFunc(c.entries[list], func(e entry) bool { return e.Version == version })
}

func (c *Catalog) lastMaterial(list string) int {
	entries := c.entries[list]
	for i := len(entries) - 1; i > 0; i-- {
		if entries[i].Material {
			return i
		}
	}
	return 0
}

// Satisfies says whether an acceptance of those versions is enough today: each of the three is its list's last material
// version or a later one. The identifiers are never compared as dates, and one no longer listed is not enough (R3).
func (c *Catalog) Satisfies(accepted Versions) bool {
	for _, list := range lists {
		if i := c.index(list, accepted.of(list)); i < c.lastMaterial(list) {
			return false
		}
	}
	return true
}

// Changes are the versions published after those, list by list. For a version that is no longer listed they are the ones
// from the last material change on (the first version of a list has no summary and is never a change).
func (c *Catalog) Changes(since Versions) []Change {
	changes := []Change{}
	for _, list := range lists {
		from := c.index(list, since.of(list)) + 1
		if from == 0 {
			from = max(c.lastMaterial(list), 1)
		}
		for _, e := range c.entries[list][from:] {
			changes = append(changes, Change{Document: list, Version: e.Version, Material: e.Material, Summary: e.Summary})
		}
	}
	return changes
}
