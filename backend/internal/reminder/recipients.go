package reminder

import "github.com/Ulisesgtz/medic-track/backend/internal/access"

// Who a claim reaches, written once for the three of them (specs/115). The accounts are gathered **by identifier** and only then
// joined: a `JOIN accounts a ON owner OR family OR …` made Postgres compare every due dose with every account (more than 80 s with
// 200 thousand of them; 0.3 s this way). `UNION` (not `UNION ALL`) keeps once whoever gets in two ways. Each branch reads `cand`
// (the due item: owner_id, child_id and, for the own branch, consultation_id).

// familyRecipients: the owner account, and the active members of its family with access to the child (specs/032): a Tutor or a
// Caregiver of the family, or the Child-role member of that child. A person's own item (no child) has no family recipients.
const familyRecipients = `SELECT cand.owner_id AS id
			  UNION
			  SELECT fm.account_id FROM family_members fm
			  WHERE cand.child_id IS NOT NULL AND fm.family_account_id = cand.owner_id AND fm.status = 'active'
			    AND (fm.role <> 'child' OR fm.child_id = cand.child_id)`

// ownRecipientsBranch: a person's own dose or appointment (specs/058) reaches, besides the person, only who asked for the reminders
// of its consultation and still sees it; one with no consultation, nobody else. access.OwnLevelSQL reads the account as `a`.
var ownRecipientsBranch = `
			  UNION
			  SELECT a.id FROM own_consultation_reminder_optins o JOIN accounts a ON a.id = o.account_id
			  WHERE cand.child_id IS NULL AND o.consultation_id = cand.consultation_id
			    AND (` + access.OwnLevelSQL("cand.owner_id") + `) >= 1`

// recipientsJoin joins to `cand` one row of `accounts a` per person to remind: the family's, plus the extra branches.
func recipientsJoin(extra string) string {
	return `CROSS JOIN LATERAL (
			  ` + familyRecipients + extra + `
			) rec
			JOIN accounts a ON a.id = rec.id`
}
