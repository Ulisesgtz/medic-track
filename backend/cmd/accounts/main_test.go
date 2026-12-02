package main

import (
	"bytes"
	"context"
	"encoding/hex"
	"net/url"
	"os"
	"testing"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/require"
)

func TestRun_Usage(t *testing.T) {
	var out, errOut bytes.Buffer
	require.Equal(t, 2, run([]string{"nope"}, &out, &errOut))
	require.Contains(t, errOut.String(), "uso:")
}

func TestRun_NeedsItsVariables(t *testing.T) {
	t.Setenv("DATABASE_URL", "")
	t.Setenv("CLERK_SECRET_KEY", "")
	var out, errOut bytes.Buffer
	require.Equal(t, 2, run([]string{"reconcile-deleted"}, &out, &errOut))
	require.Contains(t, errOut.String(), "DATABASE_URL")
}

// A database that lacks a migration is refused before Clerk is asked anything or a row is touched (spec 091).
func TestRun_RefusesADatabaseThatLacksMigrations(t *testing.T) {
	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		t.Skip("DATABASE_URL not set; skipping test that requires a live database")
	}
	ctx := context.Background()
	admin, err := pgxpool.New(ctx, dsn)
	require.NoError(t, err)
	defer admin.Close()
	name := "accountscmd_test_" + hex.EncodeToString(uuid.New().NodeID())
	_, err = admin.Exec(ctx, "CREATE DATABASE "+name)
	require.NoError(t, err)
	t.Cleanup(func() { _, _ = admin.Exec(context.Background(), "DROP DATABASE IF EXISTS "+name+" WITH (FORCE)") })
	u, err := url.Parse(dsn)
	require.NoError(t, err)
	u.Path = "/" + name
	t.Setenv("DATABASE_URL", u.String())
	t.Setenv("CLERK_SECRET_KEY", "sk_test_not_used")

	var out, errOut bytes.Buffer
	require.Equal(t, 1, run([]string{"reconcile-deleted"}, &out, &errOut))
	require.Contains(t, errOut.String(), "a la base le falta la 0001")
	require.Empty(t, out.String(), "nothing was reviewed")
}
