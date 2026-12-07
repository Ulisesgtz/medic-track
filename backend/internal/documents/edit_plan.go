package documents

import (
	"github.com/google/uuid"
)

var (
	filesInvalidErr = ValidationErrors{{Field: "files", Message: CodeInvalid}}
	linkInvalidErr  = ValidationErrors{{Field: "link", Message: CodeInvalid}}
)

// FileItem is one entry of the final list of files of an edit, parsed: Keep is a file the document has, Upload a waiting one.
// Exactly one is set.
type FileItem struct {
	Keep   uuid.UUID
	Upload uuid.UUID
}

// ParseFiles turns the list of an edit into FileItems. An entry that names both ids, neither or an id that is not a UUID is invalid.
func ParseFiles(in []FileInput) ([]FileItem, error) {
	out := make([]FileItem, 0, len(in))
	for _, f := range in {
		if (f.ID == "") == (f.UploadID == "") {
			return nil, filesInvalidErr
		}
		raw := f.ID + f.UploadID
		id, err := uuid.Parse(raw)
		if err != nil {
			return nil, filesInvalidErr
		}
		if f.ID != "" {
			out = append(out, FileItem{Keep: id})
		} else {
			out = append(out, FileItem{Upload: id})
		}
	}
	return out, nil
}

// fileRow, linkRow and savedFields are what the document has before an edit.
type fileRow struct {
	id     uuid.UUID
	object string
}

type linkRow struct {
	id   uuid.UUID
	url  string
	name *string
}

type savedFields struct {
	title, docType, studyDate string
	place, note               *string
	version                   int
}

// editPlan is what an edit does to the document, worked out without touching the database.
type editPlan struct {
	removedFiles []fileRow
	removedLinks []uuid.UUID
	newUploads   int
	newLinks     int
	changed      bool
}

// adds is how many files and links the edit puts in: the part the plan of the subject decides.
func (p editPlan) adds() int { return p.newUploads + p.newLinks }

func eqPtr(a, b *string) bool {
	if a == nil || b == nil {
		return a == b
	}
	return *a == *b
}

func sameFields(cur savedFields, c Cleaned) bool {
	return cur.title == c.Title && cur.docType == c.Type && cur.studyDate == c.StudyDate.Format("2006-01-02") &&
		eqPtr(cur.place, c.Place) && eqPtr(cur.note, c.Note)
}

// planEdit compares the final lists with what the document has. A kept id that is not the document's (or that comes twice) is
// invalid. The order of the lists is the final order, so a different order is a change too.
func planEdit(cur savedFields, c Cleaned, items []FileItem, files []fileRow, links []linkRow) (editPlan, error) {
	p := editPlan{}
	filesChanged, err := p.planFiles(items, files)
	if err != nil {
		return editPlan{}, err
	}
	linksChanged, err := p.planLinks(c.Links, links)
	if err != nil {
		return editPlan{}, err
	}
	p.changed = !sameFields(cur, c) || filesChanged || linksChanged
	return p, nil
}

func (p *editPlan) planFiles(items []FileItem, files []fileRow) (changed bool, err error) {
	keptOrder, err := keptFiles(items, files)
	if err != nil {
		return false, err
	}
	p.newUploads = len(items) - len(keptOrder)
	kept := map[uuid.UUID]bool{}
	for _, id := range keptOrder {
		kept[id] = true
	}
	for _, f := range files {
		if !kept[f.id] {
			p.removedFiles = append(p.removedFiles, f)
		}
	}
	return p.newUploads > 0 || len(p.removedFiles) > 0 || !sameFileOrder(keptOrder, files), nil
}

// keptFiles is the saved files the final list keeps, in its order; one that is not the document's or that comes twice is invalid.
func keptFiles(items []FileItem, files []fileRow) ([]uuid.UUID, error) {
	have := map[uuid.UUID]bool{}
	for _, f := range files {
		have[f.id] = true
	}
	seen := map[uuid.UUID]bool{}
	var order []uuid.UUID
	for _, it := range items {
		if it.Keep == uuid.Nil {
			continue
		}
		if !have[it.Keep] || seen[it.Keep] {
			return nil, filesInvalidErr
		}
		seen[it.Keep] = true
		order = append(order, it.Keep)
	}
	return order, nil
}

func sameFileOrder(kept []uuid.UUID, files []fileRow) bool {
	if len(kept) != len(files) {
		return false
	}
	for i, f := range files {
		if kept[i] != f.id {
			return false
		}
	}
	return true
}

func (p *editPlan) planLinks(links []Link, cur []linkRow) (changed bool, err error) {
	have := map[uuid.UUID]bool{}
	for _, l := range cur {
		have[l.id] = true
	}
	kept := map[uuid.UUID]bool{}
	for i, l := range links {
		if l.ID == nil {
			p.newLinks++
			changed = true
			continue
		}
		if !have[*l.ID] || kept[*l.ID] {
			return false, linkInvalidErr
		}
		kept[*l.ID] = true
		changed = changed || !sameLinkAt(cur, i, l)
	}
	for _, l := range cur {
		if !kept[l.id] {
			p.removedLinks = append(p.removedLinks, l.id)
			changed = true
		}
	}
	return changed, nil
}

// sameLinkAt is whether the link in position i of the final list is the saved one in that position, unchanged.
func sameLinkAt(cur []linkRow, i int, l Link) bool {
	return i < len(cur) && cur[i].id == *l.ID && cur[i].url == l.URL && eqPtr(cur[i].name, l.Name)
}
