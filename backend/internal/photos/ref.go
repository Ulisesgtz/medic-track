package photos

import "fmt"

// Ref is what the database keeps of a photo that lives in the bucket: the opaque name, the size of the image before it was
// encrypted and its format (detected when it was saved, so a download or a PDF never has to fetch it to know the extension).
type Ref struct {
	Object string
	Size   int
	Type   string
}

// HasPhotoSQL is the condition «this row has a photo» for the tables whose `photo` is never NULL (consultations and the
// vaccination card photos: «none» is an empty bytea), with the alias of the table (or "").
func HasPhotoSQL(alias string) string {
	p := prefix(alias)
	return fmt.Sprintf("(%sphoto_object IS NOT NULL OR octet_length(%sphoto) > 0)", p, p)
}

// HasCabinetPhotoSQL is the same for the medicine cabinet, whose `photo` is NULL when there is none.
func HasCabinetPhotoSQL(alias string) string {
	p := prefix(alias)
	return fmt.Sprintf("(%sphoto_object IS NOT NULL OR %sphoto IS NOT NULL)", p, p)
}

func prefix(alias string) string {
	if alias == "" {
		return ""
	}
	return alias + "."
}
