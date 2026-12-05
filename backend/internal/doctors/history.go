package doctors

import (
	"context"
	"fmt"
	"time"

	"github.com/google/uuid"

	"github.com/Ulisesgtz/medic-track/backend/internal/access"
)

// Subject is who a consultation or an appointment is about: a child, or the person themself (an own one, specs/058). Mine says
// the own one is the session's.
type Subject struct {
	ChildID *uuid.UUID
	Name    string
	Own     bool
	Mine    bool
}

// LinkedAppointment is a scheduled appointment of a doctor that is still ahead.
type LinkedAppointment struct {
	ID          uuid.UUID
	ScheduledAt time.Time
	Subject     Subject
	Note        string
}

// LinkedConsultation is a consultation linked to a doctor.
type LinkedConsultation struct {
	ID          uuid.UUID
	ConsultDate time.Time
	Subject     Subject
	Symptoms    []string
}

// What a doctor's detail lists is only what the actor could open anyway (the very level rule of the routes, at least Mark) and
// only while the link is valid: a Tutor never sees an own consultation the owner did not share (research R3).
const joinsOfLinked = `
	JOIN accounts a ON a.id = $2
	LEFT JOIN children ch ON ch.id = %[1]s.child_id
	JOIN accounts owner ON owner.id = %[1]s.account_id
	LEFT JOIN accounts person ON person.id = %[1]s.account_id AND %[1]s.child_id IS NULL
	LEFT JOIN family_members m ON m.account_id = a.id AND m.family_account_id = owner.id AND m.status = 'active'`

func subjectOf(childID *uuid.UUID, childName, personName string, accountID, actor uuid.UUID) Subject {
	if childID != nil {
		return Subject{ChildID: childID, Name: childName}
	}
	return Subject{Own: true, Name: personName, Mine: accountID == actor}
}

// Linked lists what is linked to the doctor and the actor may open: the appointments still ahead (soonest first) and the
// consultations (most recent first).
func (r *Repository) Linked(ctx context.Context, doctorID, actor uuid.UUID, now time.Time) ([]LinkedAppointment, []LinkedConsultation, error) {
	appointments, err := r.linkedAppointments(ctx, doctorID, actor, now)
	if err != nil {
		return nil, nil, err
	}
	consultations, err := r.linkedConsultations(ctx, doctorID, actor)
	if err != nil {
		return nil, nil, err
	}
	return appointments, consultations, nil
}

func (r *Repository) linkedAppointments(ctx context.Context, doctorID, actor uuid.UUID, now time.Time) ([]LinkedAppointment, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT ap.id, ap.starts_at, ap.note, ap.child_id, COALESCE(ch.first_name, ''), COALESCE(person.first_name, ''), ap.account_id
		FROM consultation_appointments ap`+fmt.Sprintf(joinsOfLinked, "ap")+`
		WHERE ap.doctor_id = $1 AND `+ValidLinkSQL("ap")+` AND ap.status = 'scheduled' AND ap.starts_at >= $3
		  AND (`+access.AppointmentLevelSQL()+`) >= 1
		ORDER BY ap.starts_at, ap.id`, doctorID, actor, now)
	if err != nil {
		return nil, fmt.Errorf("listing the doctor's appointments: %w", err)
	}
	defer rows.Close()
	out := []LinkedAppointment{}
	for rows.Next() {
		var a LinkedAppointment
		var childID *uuid.UUID
		var childName, personName string
		var accountID uuid.UUID
		if err := rows.Scan(&a.ID, &a.ScheduledAt, &a.Note, &childID, &childName, &personName, &accountID); err != nil {
			return nil, fmt.Errorf("scanning an appointment of the doctor: %w", err)
		}
		a.Subject = subjectOf(childID, childName, personName, accountID, actor)
		out = append(out, a)
	}
	return out, rows.Err()
}

func (r *Repository) linkedConsultations(ctx context.Context, doctorID, actor uuid.UUID) ([]LinkedConsultation, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT k.id, k.consult_date, k.child_id, COALESCE(ch.first_name, ''), COALESCE(person.first_name, ''), k.account_id,
		       COALESCE((SELECT array_agg(s.name ORDER BY s.sort_order)
		                 FROM consultation_symptoms cs JOIN symptoms s ON s.code = cs.symptom_code
		                 WHERE cs.consultation_id = k.id), '{}')
		FROM consultations k`+fmt.Sprintf(joinsOfLinked, "k")+`
		WHERE k.doctor_id = $1 AND `+ValidLinkSQL("k")+`
		  AND (`+access.ConsultationLevelSQL()+`) >= 1
		ORDER BY k.consult_date DESC, k.created_at DESC, k.id`, doctorID, actor)
	if err != nil {
		return nil, fmt.Errorf("listing the doctor's consultations: %w", err)
	}
	defer rows.Close()
	out := []LinkedConsultation{}
	for rows.Next() {
		var c LinkedConsultation
		var childID *uuid.UUID
		var childName, personName string
		var accountID uuid.UUID
		if err := rows.Scan(&c.ID, &c.ConsultDate, &childID, &childName, &personName, &accountID, &c.Symptoms); err != nil {
			return nil, fmt.Errorf("scanning a consultation of the doctor: %w", err)
		}
		c.Subject = subjectOf(childID, childName, personName, accountID, actor)
		out = append(out, c)
	}
	return out, rows.Err()
}
