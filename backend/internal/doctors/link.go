package doctors

import (
	"context"
	"fmt"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// The directory a consultation or an appointment may link to is its family's: the owner account of the family its own account
// is an active member of, or its own account when it is not. This is derived on every read and never stored, so a person who
// leaves a family, a family owner (with nobody active) who joins another one or a union of children (specs/074) can never show
// a doctor of a family the record no longer belongs to.

// DirectoryAccountSQL is the account whose directory the account given as an SQL expression uses.
func DirectoryAccountSQL(accountExpr string) string {
	return `COALESCE((SELECT fm.family_account_id FROM family_members fm WHERE fm.account_id = ` + accountExpr +
		` AND fm.status = 'active'), ` + accountExpr + `)`
}

// ValidLinkSQL is the condition «this row's doctor is a doctor of its family's directory» for a consultation or an appointment
// aliased `alias` (both carry `doctor_id` and `account_id`). A link that is not valid reads as «no doctor of the directory».
func ValidLinkSQL(alias string) string {
	return `(` + alias + `.doctor_id IS NOT NULL AND EXISTS (
		SELECT 1 FROM family_doctors fd
		WHERE fd.id = ` + alias + `.doctor_id AND fd.account_id = ` + DirectoryAccountSQL(alias+".account_id") + `))`
}

// Querier is a pool or a transaction.
type Querier interface {
	QueryRow(ctx context.Context, sql string, args ...any) pgx.Row
}

// ValidDoctorForAccount says whether the doctor belongs to the directory the account uses: the check made when a consultation
// or an appointment is written with a `doctorId`, in the same transaction as the write. It holds the doctor's row (`FOR KEY SHARE`)
// until that transaction ends, so a removal at the same time waits and the foreign key cannot fail the write.
func ValidDoctorForAccount(ctx context.Context, q Querier, doctorID, accountID uuid.UUID) (bool, error) {
	var ok bool
	err := q.QueryRow(ctx, `
		SELECT EXISTS (SELECT 1 FROM family_doctors fd WHERE fd.id = $1 AND fd.account_id = `+DirectoryAccountSQL("$2::uuid")+` FOR KEY SHARE OF fd)`,
		doctorID, accountID).Scan(&ok)
	if err != nil {
		return false, fmt.Errorf("checking the doctor: %w", err)
	}
	return ok, nil
}
