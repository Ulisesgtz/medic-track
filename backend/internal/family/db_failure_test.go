package family_test

import (
	"context"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/internal/family"
)

// A database that fails is an error for the caller, never an empty answer that looks like "nothing there" (and never a panic).
// Every operation of the repository and the service is called with a context that has already ended.
func TestADatabaseFailureIsAnErrorForEveryOperation(t *testing.T) {
	e := newEnv(t)
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	id, other, hash := uuid.New(), uuid.New(), []byte("hash")

	repo := map[string]func() error{
		"AccountIDByClerk": func() error { _, err := e.repo.AccountIDByClerk(ctx, "user_x"); return err },
		"FamilyOf":         func() error { _, _, err := e.repo.FamilyOf(ctx, id); return err },
		"Owner":            func() error { _, _, err := e.repo.Owner(ctx, id); return err },
		"ListMembers":      func() error { _, err := e.repo.ListMembers(ctx, id); return err },
		"ListInvitations":  func() error { _, err := e.repo.ListInvitations(ctx, id); return err },
		"CreateInvitation": func() error {
			_, err := e.repo.CreateInvitation(ctx, id, id, "a@example.com", family.RoleTutor, nil, hash, family.EmailRequest{})
			return err
		},
		"Resend":         func() error { _, err := e.repo.Resend(ctx, id, other, hash, family.EmailRequest{}); return err },
		"Cancel":         func() error { return e.repo.Cancel(ctx, id, other) },
		"PreviewByToken": func() error { _, err := e.repo.PreviewByToken(ctx, hash); return err },
		"Accept":         func() error { _, err := e.repo.Accept(ctx, hash, id, "a@example.com"); return err },
		"Decline":        func() error { return e.repo.Decline(ctx, hash, "a@example.com") },
		"Leave":          func() error { return e.repo.Leave(ctx, id) },
		"RemoveMember":   func() error { return e.repo.RemoveMember(ctx, id, other, id) },
		"SetEmailStatus": func() error {
			_, err := e.repo.SetEmailStatus(ctx, id, hash, family.EmailSending, family.EmailSent)
			return err
		},
		"StillCurrent":      func() error { _, err := e.repo.StillCurrent(ctx, id, hash); return err },
		"SweepStaleSending": func() error { _, err := e.repo.SweepStaleSending(ctx, time.Minute); return err },
		"AccountFirstName":  func() error { _, err := e.repo.AccountFirstName(ctx, id); return err },
	}
	for name, call := range repo {
		t.Run("repository "+name, func(t *testing.T) { require.Error(t, call()) })
	}

	svc := map[string]func() error{
		"View": func() error { _, err := e.service.View(ctx, "user_x"); return err },
		"Invite": func() error {
			_, err := e.service.Invite(ctx, "user_x", family.InviteInput{Email: "a@example.com", Role: "tutor"})
			return err
		},
		"Resend":       func() error { _, err := e.service.Resend(ctx, "user_x", id); return err },
		"Cancel":       func() error { return e.service.Cancel(ctx, "user_x", id) },
		"Preview":      func() error { _, err := e.service.Preview(ctx, "user_x", "token"); return err },
		"Accept":       func() error { _, err := e.service.Accept(ctx, "user_x", "token"); return err },
		"Decline":      func() error { return e.service.Decline(ctx, "user_x", "token") },
		"Leave":        func() error { return e.service.Leave(ctx, "user_x") },
		"RemoveMember": func() error { return e.service.RemoveMember(ctx, "user_x", id) },
	}
	for name, call := range svc {
		t.Run("service "+name, func(t *testing.T) { require.Error(t, call()) })
	}
}
