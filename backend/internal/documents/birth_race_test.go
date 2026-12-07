package documents_test

import (
	"context"
	"sync"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/internal/account"
	"github.com/Ulisesgtz/medic-track/backend/internal/childprofile"
	"github.com/Ulisesgtz/medic-track/backend/internal/documents"
)

// specs/103 T043 (with T014): correcting the birth date while a document is being written never leaves a study dated before the
// birth. Both take the child's row (the document's write locks it like the birth correction does), so one waits for the other:
// the document is saved before the correction (and the correction is then refused, 409) or after it (and the date is refused).
func TestCreate_ABirthDateCorrectionAtTheSameTimeNeverLeavesADocumentBeforeIt(t *testing.T) {
	ctx := context.Background()
	for i := 0; i < 8; i++ {
		e := newEnv(t, account.PlanPaid)
		profile := childprofile.NewService(childprofile.NewRepository(e.pool))
		h := 85.0
		in := childprofile.Input{FirstName: "Mateo", LastName: "Prueba", BirthDate: e.fam.birth.AddDate(0, 6, 0).Format("2006-01-02"), Height: &h}

		var wg sync.WaitGroup
		var corrected bool
		var created bool
		wg.Add(2)
		go func() {
			defer wg.Done()
			_, err := profile.Update(ctx, e.fam.childID, e.fam.accountID, in)
			corrected = err == nil
		}()
		go func() {
			defer wg.Done()
			_, err := e.create(t, documents.Input{Title: "Estudio", Type: documents.TypeOther,
				StudyDate: e.fam.birth.AddDate(0, 1, 0).Format("2006-01-02"), Links: []documents.LinkInput{{URL: "https://x.example/a"}}})
			created = err == nil
		}()
		wg.Wait()

		var before int
		require.NoError(t, e.pool.QueryRow(ctx, `SELECT count(*) FROM documents d JOIN children c ON c.id = d.child_id
			WHERE c.id = $1 AND d.study_date < c.birth_date`, e.fam.childID).Scan(&before))
		require.Zero(t, before)
		require.False(t, corrected && created, "both cannot win: the document is before the new birth date")
	}
}
