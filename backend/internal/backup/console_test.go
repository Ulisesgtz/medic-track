package backup

import (
	"errors"
	"fmt"
	"strings"
	"testing"
)

const secretText = "https://user:s3cret@bucket-privado.r2.example/key"

func TestConsoleLine_EveryStepSaysItsFixedMessage(t *testing.T) {
	for failure, message := range messages {
		t.Run(string(failure), func(t *testing.T) {
			line := ConsoleLine("respaldo", stepErr(failure, errors.New(secretText)))
			want := "respaldo falló: " + message + " (" + string(failure) + ")"
			if line != want {
				t.Fatalf("line = %q, want %q", line, want)
			}
		})
	}
}

func TestConsoleLine_WrappedStepErrorIsFound(t *testing.T) {
	err := fmt.Errorf("outer: %w", stepErr(FailUpload, errors.New(secretText)))
	line := ConsoleLine("respaldo", err)
	if !strings.Contains(line, FailUpload.Message()) || !strings.Contains(line, "(upload)") {
		t.Fatalf("line = %q", line)
	}
}

func TestConsoleLine_WithoutStepErrorIsGeneric(t *testing.T) {
	line := ConsoleLine("comprobación", errors.New(secretText))
	if line != "comprobación falló: The backup failed" {
		t.Fatalf("line = %q", line)
	}
}

func TestConsoleLine_NeverPrintsTheOriginalText(t *testing.T) {
	for _, err := range []error{errors.New(secretText), stepErr(FailDump, errors.New(secretText)), fmt.Errorf("x: %w", stepErr(FailRestore, errors.New(secretText)))} {
		line := ConsoleLine("respaldo", err)
		for _, leak := range []string{"s3cret", "bucket-privado", "https://"} {
			if strings.Contains(line, leak) {
				t.Fatalf("line leaks %q: %q", leak, line)
			}
		}
	}
}
