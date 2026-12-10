// Package access answers "what can this session do with this child?" (specs/032-compartir-con-familia, research R3). It
// replaces the old "does the session own it?" (internal/ownership) for children, consultations and doses: a child's data
// belongs to its owner account, and other people reach it through a membership (a family), so the answer is a level, not a
// yes or no.
//
// The levels: None (no access), Mark (see everything of the child and mark doses) and Full (everything). The owner account
// and a Tutor are Full; a Caregiver is Mark; a Child-role member is Mark for their own child only. A person who is not
// the owner is capped at Mark when the owner's plan is not paid (they keep seeing and marking, FR-024) — derived on every
// request, nothing stored, so quitting someone or a plan change takes effect at once.
package access

import (
	"context"
	"errors"
	"fmt"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/Ulisesgtz/medic-track/backend/internal/deletionstate"
)

// Level is how much a session can do with a child.
type Level int

const (
	// None: no access (the resource is answered as forbidden, the same as one that doesn't exist).
	None Level = iota
	// Mark: see everything of the child and mark/unmark doses (the ones they marked).
	Mark
	// Full: everything the owner can do.
	Full
)

// AtLeast reports whether l is at least min.
func (l Level) AtLeast(min Level) bool { return l >= min }

// Access is what the session can do, with the session's own account (the actor: whose name goes on a dose it marks).
type Access struct {
	Level Level
	// ActorAccountID is the account of the session; uuid.Nil if the session has no PediTrack account yet.
	ActorAccountID uuid.UUID
	// ActorDeviceID is the child's phone (specs/047) when the actor is a device and not an account; uuid.Nil otherwise. Never both.
	ActorDeviceID uuid.UUID
}

type contextKey struct{}

// WithAccess stores what the session can do for the request.
func WithAccess(ctx context.Context, a Access) context.Context {
	return context.WithValue(ctx, contextKey{}, a)
}

// FromContext returns what RequireAccess found out for the request.
func FromContext(ctx context.Context) (Access, bool) {
	a, ok := ctx.Value(contextKey{}).(Access)
	return a, ok
}

// AuthorID is the id a mark is stored and compared by: the child's phone when the actor is one, otherwise the account. The two
// are different random UUIDs, so one can never be taken for the other; `takenBy.mine` and «unmark only what is yours» use it.
func (a Access) AuthorID() uuid.UUID {
	if a.ActorDeviceID != uuid.Nil {
		return a.ActorDeviceID
	}
	return a.ActorAccountID
}

// Repository runs the access queries.
type Repository struct {
	pool *pgxpool.Pool
}

// NewRepository creates a Repository backed by the given pool.
func NewRepository(pool *pgxpool.Pool) *Repository {
	return &Repository{pool: pool}
}

// levelCase computes the level of the actor account `a` over the owner account `owner` (and, for a child-role member, over
// the child `ch`; pass "TRUE" for `childOK` where no single child is involved). `m` is the actor's active membership in
// the owner's family, if any. 2 = Full, 1 = Mark, 0 = None. While the owner's own deletion is pending (specs/070) her
// Tutors are capped at Mark: until the date they see and mark the children, and create or edit nothing.
func levelCase(childOK string) string { return levelCaseFor(childOK, `owner.plan = 'paid'`) }

// levelCaseFor is levelCase with the condition a Tutor needs to be Full: the family's plan for nearly everything; `TRUE` for the
// few things a Tutor keeps doing after the plan lapses (specs/105: seeing and cutting the doctor's links).
func levelCaseFor(childOK, tutorFullIf string) string {
	return `CASE
		WHEN owner.id = a.id THEN 2
		WHEN m.id IS NULL THEN 0
		WHEN m.role = 'child' AND NOT (` + childOK + `) THEN 0
		WHEN m.role = 'tutor' AND ` + tutorFullIf + ` AND NOT ` + deletionstate.PendingAccountSQL("owner.id") + ` THEN 2
		ELSE 1
	END`
}

// onChild: the actor is chosen by `actorWhere`; $1 is the actor key, $2 the child.
func onChildQuery(actorWhere string) string { return onChildQueryFor(actorWhere, levelCase("m.child_id = ch.id")) }

func onChildQueryFor(actorWhere, level string) string {
	return `
		SELECT a.id, ` + level + `
		FROM accounts a
		JOIN children ch ON ch.id = $2
		JOIN accounts owner ON owner.id = ch.account_id
		LEFT JOIN family_members m
		       ON m.account_id = a.id AND m.family_account_id = owner.id AND m.status = 'active'
		WHERE ` + actorWhere
}

// ownLevelCase is the level of the actor account `a` over something of the person `person` themself — their own
// consultations and appointments (specs/058-consultas-del-titular, research R3): Full for that person; Mark when the person
// shares their consultations (own_consultation_sharing) and the actor is, in the person's family, its owner or an active
// Tutor; None otherwise (a Caregiver, a Child-role member, someone of another family, a stranger). The person's family is
// the one they own (if it has anyone active) or the one they are an active member of. The plan is not asked: once shared,
// a family that stops paying keeps seeing and marking, as a Tutor does with the children (research R5).
func ownLevelCase(person string) string {
	return OwnLevelSQL(person)
}

// OwnLevelSQL is ownLevelCase for the queries of other packages (the reminders of a person's own doses, specs/058), so
// they decide who may be reminded with the very same rule as the routes: an SQL expression worth 2, 1 or 0, over the
// actor account aliased `a` and the person given as an SQL expression.
func OwnLevelSQL(person string) string {
	return `CASE
		WHEN a.id = ` + person + ` THEN 2
		WHEN EXISTS (SELECT 1 FROM own_consultation_sharing sh WHERE sh.account_id = ` + person + ` AND sh.shared)
		 AND EXISTS (
			SELECT 1
			FROM (
				SELECT ` + person + ` AS fam
				WHERE EXISTS (SELECT 1 FROM family_members pm WHERE pm.family_account_id = ` + person + ` AND pm.status = 'active')
				UNION ALL
				SELECT pm.family_account_id FROM family_members pm WHERE pm.account_id = ` + person + ` AND pm.status = 'active'
			) f
			WHERE a.id = f.fam
			   OR EXISTS (SELECT 1 FROM family_members tm
			              WHERE tm.family_account_id = f.fam AND tm.account_id = a.id AND tm.status = 'active' AND tm.role = 'tutor')
		 ) THEN 1
		ELSE 0
	END`
}

// onConsultationQuery: a child's consultation is resolved through its child; a person's own (no child, specs/058) by
// ownLevelCase over its account.
func onConsultationQuery(actorWhere string) string {
	return `
		SELECT a.id, ` + ConsultationLevelSQL() + `
		FROM accounts a
		JOIN consultations k ON k.id = $2
		LEFT JOIN children ch ON ch.id = k.child_id
		JOIN accounts owner ON owner.id = k.account_id
		LEFT JOIN family_members m
		       ON m.account_id = a.id AND m.family_account_id = owner.id AND m.status = 'active'
		WHERE ` + actorWhere
}

// ConsultationLevelSQL is the level an actor has over a consultation as an SQL expression (2, 1 or 0) over the aliases the
// access queries use: `a` the actor account, `k` the consultation, `ch` its child (LEFT JOIN), `owner` the account that owns
// it and `m` the actor's active membership in the owner's family (LEFT JOIN). The directory of doctors (specs/099) filters
// with the very same rule, so it never lists a consultation the person could not open.
func ConsultationLevelSQL() string {
	return `CASE WHEN k.child_id IS NULL THEN ` + ownLevelCase("k.account_id") + `
		                  ELSE ` + levelCase("m.child_id = ch.id") + ` END`
}

// onPersonQuery: access over a person's profile (specs/058: their own consultations, overview, history and appointments).
func onPersonQuery(actorWhere string) string {
	return `
		SELECT a.id, ` + ownLevelCase("person.id") + `
		FROM accounts a
		JOIN accounts person ON person.id = $2
		WHERE ` + actorWhere
}

// onAccountQuery: access over a family's owner account itself (adding children to the family). A Child-role member has
// none of it.
func onAccountQuery(actorWhere string) string {
	return `
		SELECT a.id, ` + levelCase("FALSE") + `
		FROM accounts a
		JOIN accounts owner ON owner.id = $2
		LEFT JOIN family_members m
		       ON m.account_id = a.id AND m.family_account_id = owner.id AND m.status = 'active'
		WHERE ` + actorWhere
}

const (
	byClerkUser = `a.clerk_user_id = $1`
	byAccount   = `a.id = $1::uuid`
)

func (r *Repository) run(ctx context.Context, query string, key any, id uuid.UUID) (Access, error) {
	var actor uuid.UUID
	var level int
	err := r.pool.QueryRow(ctx, query, key, id).Scan(&actor, &level)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			// No account for the session, or no such resource: nothing is reachable.
			return Access{Level: None}, nil
		}
		return Access{}, fmt.Errorf("resolving access: %w", err)
	}
	return Access{Level: Level(level), ActorAccountID: actor}, nil
}

// OnChild is what the Clerk session can do with the child. An empty clerkUserID never has access.
func (r *Repository) OnChild(ctx context.Context, clerkUserID string, childID uuid.UUID) (Access, error) {
	if clerkUserID == "" {
		return Access{Level: None}, nil
	}
	return r.run(ctx, onChildQuery(byClerkUser), clerkUserID, childID)
}

// OnChildAsTutor is OnChild for what a Tutor keeps doing after the family's plan lapses (specs/105 FR-024: seeing and cutting the
// doctor's links): the owner and any active Tutor are Full whatever the plan; a Caregiver and a Child-role member stay at Mark.
// Everything else about the level is OnChild's (an owner whose deletion is pending still caps her Tutors at Mark).
func (r *Repository) OnChildAsTutor(ctx context.Context, clerkUserID string, childID uuid.UUID) (Access, error) {
	if clerkUserID == "" {
		return Access{Level: None}, nil
	}
	query := onChildQueryFor(byClerkUser, levelCaseFor("m.child_id = ch.id", "TRUE"))
	return r.run(ctx, query, clerkUserID, childID)
}

// OnConsultation is what the Clerk session can do with the consultation (resolved through its child).
func (r *Repository) OnConsultation(ctx context.Context, clerkUserID string, consultationID uuid.UUID) (Access, error) {
	if clerkUserID == "" {
		return Access{Level: None}, nil
	}
	return r.run(ctx, onConsultationQuery(byClerkUser), clerkUserID, consultationID)
}

// OnPerson is what the Clerk session can do with a person's profile and own consultations (specs/058): Full for the person,
// Mark for a Tutor of their family while they share, None otherwise.
func (r *Repository) OnPerson(ctx context.Context, clerkUserID string, accountID uuid.UUID) (Access, error) {
	if clerkUserID == "" {
		return Access{Level: None}, nil
	}
	return r.run(ctx, onPersonQuery(byClerkUser), clerkUserID, accountID)
}

// OfAccountOnConsultation is what an account (not a session) can do with the consultation: the «Tomada» button of a reminder of
// a person's own dose (specs/058) knows the device's account, not a Clerk session.
func (r *Repository) OfAccountOnConsultation(ctx context.Context, accountID, consultationID uuid.UUID) (Level, error) {
	got, err := r.run(ctx, onConsultationQuery(byAccount), accountID, consultationID)
	return got.Level, err
}

// OnAccount is what the Clerk session can do with a family's owner account (adding children to that family).
func (r *Repository) OnAccount(ctx context.Context, clerkUserID string, ownerAccountID uuid.UUID) (Access, error) {
	if clerkUserID == "" {
		return Access{Level: None}, nil
	}
	return r.run(ctx, onAccountQuery(byClerkUser), clerkUserID, ownerAccountID)
}

// OfAccountOnChild is what an account (not a session) can do with the child: the "Tomada" button of a reminder knows the
// device's account, not a Clerk session.
func (r *Repository) OfAccountOnChild(ctx context.Context, accountID, childID uuid.UUID) (Level, error) {
	got, err := r.run(ctx, onChildQuery(byAccount), accountID, childID)
	return got.Level, err
}

// onRoutineQuery: access over a supplement routine (specs/033), resolved through its child. A routine without a child is a
// parent's own (part 3): Full for the account it belongs to and None for everybody else — nobody in the family sees it.
func onRoutineQuery(actorWhere string) string {
	return `
		SELECT a.id, CASE
			WHEN sr.child_id IS NULL THEN CASE WHEN a.id = sr.account_id THEN 2 ELSE 0 END
			ELSE ` + levelCase("m.child_id = ch.id") + `
		END
		FROM accounts a
		JOIN supplement_routines sr ON sr.id = $2
		LEFT JOIN children ch ON ch.id = sr.child_id
		JOIN accounts owner ON owner.id = sr.account_id
		LEFT JOIN family_members m
		       ON m.account_id = a.id AND m.family_account_id = owner.id AND m.status = 'active'
		WHERE ` + actorWhere
}

// OnRoutine is what the Clerk session can do with the supplement routine (resolved through its child).
func (r *Repository) OnRoutine(ctx context.Context, clerkUserID string, routineID uuid.UUID) (Access, error) {
	if clerkUserID == "" {
		return Access{Level: None}, nil
	}
	return r.run(ctx, onRoutineQuery(byClerkUser), clerkUserID, routineID)
}

// onAppointmentQuery: access over a consultation's appointment (specs/033, part 2), resolved through its child.
func onAppointmentQuery(actorWhere string) string {
	return `
		SELECT a.id, ` + AppointmentLevelSQL() + `
		FROM accounts a
		JOIN consultation_appointments ap ON ap.id = $2
		LEFT JOIN children ch ON ch.id = ap.child_id
		JOIN accounts owner ON owner.id = ap.account_id
		LEFT JOIN family_members m
		       ON m.account_id = a.id AND m.family_account_id = owner.id AND m.status = 'active'
		WHERE ` + actorWhere
}

// AppointmentLevelSQL is ConsultationLevelSQL for an appointment `ap` (the same aliases `a`, `ch`, `owner` and `m`).
func AppointmentLevelSQL() string {
	return `CASE WHEN ap.child_id IS NULL THEN ` + ownLevelCase("ap.account_id") + `
		                  ELSE ` + levelCase("m.child_id = ch.id") + ` END`
}

// OnAppointment is what the Clerk session can do with the appointment (resolved through its child).
func (r *Repository) OnAppointment(ctx context.Context, clerkUserID string, appointmentID uuid.UUID) (Access, error) {
	if clerkUserID == "" {
		return Access{Level: None}, nil
	}
	return r.run(ctx, onAppointmentQuery(byClerkUser), clerkUserID, appointmentID)
}

// onDoctorQuery: access over a doctor of the family's directory (specs/099): the rule of the family's owner account the doctor
// belongs to, the same as the medicine cabinet's. A doctor that does not exist gives no row, so it is None.
func onDoctorQuery(actorWhere string) string {
	return `
		SELECT a.id, ` + levelCase("FALSE") + `
		FROM accounts a
		JOIN family_doctors d ON d.id = $2
		JOIN accounts owner ON owner.id = d.account_id
		LEFT JOIN family_members m
		       ON m.account_id = a.id AND m.family_account_id = owner.id AND m.status = 'active'
		WHERE ` + actorWhere
}

// OnDoctor is what the Clerk session can do with a doctor of the family's directory (None when it does not exist or is of
// another family).
func (r *Repository) OnDoctor(ctx context.Context, clerkUserID string, doctorID uuid.UUID) (Access, error) {
	if clerkUserID == "" {
		return Access{Level: None}, nil
	}
	return r.run(ctx, onDoctorQuery(byClerkUser), clerkUserID, doctorID)
}

// RowQuerier is a pool or a transaction.
type RowQuerier interface {
	QueryRow(ctx context.Context, sql string, args ...any) pgx.Row
}

// LevelOnAccountIn is what an account (not a session) can do with a family's owner account, read with the caller's own pool or
// transaction (the union of two children, specs/074, decides it inside its transaction). The same rule as OnAccount.
func LevelOnAccountIn(ctx context.Context, q RowQuerier, actorAccountID, ownerAccountID uuid.UUID) (Level, error) {
	var actor uuid.UUID
	var level int
	err := q.QueryRow(ctx, onAccountQuery(byAccount), actorAccountID, ownerAccountID).Scan(&actor, &level)
	if errors.Is(err, pgx.ErrNoRows) {
		return None, nil
	}
	if err != nil {
		return None, fmt.Errorf("resolving access: %w", err)
	}
	return Level(level), nil
}
