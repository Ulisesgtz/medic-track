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
func HasPhotoSQL(alias string) string { return hasPhoto(alias, "octet_length(%sphoto) > 0") }

// HasCabinetPhotoSQL is the same for the medicine cabinet, whose `photo` is NULL when there is none.
func HasCabinetPhotoSQL(alias string) string { return hasPhoto(alias, "%sphoto IS NOT NULL") }

// hasPhoto: in the bucket, or still in the database (bytesCond, with the table's prefix in its %s).
func hasPhoto(alias, bytesCond string) string {
	p := ""
	if alias != "" {
		p = alias + "."
	}
	return fmt.Sprintf("(%sphoto_object IS NOT NULL OR "+bytesCond+")", p, p)
}
