package reminder_test

import (
	"context"
	"time"

	"github.com/google/uuid"

	"github.com/Ulisesgtz/medic-track/backend/internal/reminder"
)

// markTaken and markWithToken keep the tests that only care about the mark (not the state it answers with) short.
func markTaken(repo *reminder.Repository, ctx context.Context, doseID, deviceID uuid.UUID) error {
	_, err := repo.MarkTakenByAction(ctx, doseID, deviceID, time.Now())
	return err
}

func markWithToken(svc *reminder.Service, ctx context.Context, token string) error {
	_, err := svc.MarkTakenWithToken(ctx, token)
	return err
}
