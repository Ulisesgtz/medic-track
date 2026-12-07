package documents_test

import (
	"testing"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/internal/documents"
)

func TestSubject_AChildOrAPerson(t *testing.T) {
	child := uuid.New()
	s := documents.ChildSubject(child)
	require.True(t, s.IsChild())
	require.Equal(t, child, *s.ChildID)

	acc := uuid.New()
	p := documents.PersonSubject(acc)
	require.False(t, p.IsChild())
	require.Equal(t, acc, p.AccountID)
}

func TestErrors_NameFieldsAndVersionButNeverTheValue(t *testing.T) {
	_, errs := documents.Validate(documents.Input{Title: "", Type: "x", StudyDate: ""}, clock)
	require.Equal(t, "invalid fields: title, type, studyDate", errs.Error())
	require.NotEmpty(t, (&documents.ConflictError{CurrentVersion: 3}).Error())
}
