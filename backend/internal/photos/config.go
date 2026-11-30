package photos

import (
	"fmt"
	"net/url"
	"sort"
	"strings"
	"time"

	"filippo.io/age"

	"github.com/Ulisesgtz/medic-track/backend/internal/objectstore"
)

// Config is how the API reaches the bucket of photos. Its String never prints a secret.
type Config struct {
	AccountID   string
	Bucket      string
	AccessKeyID string
	SecretKey   string
	Identities  []*age.X25519Identity
	// Memory keeps the objects in the process (PHOTOS_DRIVER=memory): only for the E2E and local development.
	Memory bool
}

// String describes the configuration without any secret.
func (c Config) String() string {
	if c.Memory {
		return "photos{driver=memory}"
	}
	return fmt.Sprintf("photos{bucket=%s keys=%d}", c.Bucket, len(c.Identities))
}

// Settings is what LoadConfig decided: the configuration, whether photos go to the bucket, and the line for the console when
// they do not.
type Settings struct {
	Config  Config
	Enabled bool
	// Note says, once at startup, why photos stay in the database (the names of the missing variables, never a value).
	Note string
}

// LoadConfig reads the environment. Without the variables photos stay in the database as before (Enabled false, a Note);
// with a half of them they stay too, and the Note names what is missing. Only an invalid value is an error.
func LoadConfig(getenv func(string) string) (Settings, error) {
	driver := strings.TrimSpace(getenv("PHOTOS_DRIVER"))
	switch driver {
	case "":
		return fromBucket(getenv)
	case "memory":
		return fromMemory(getenv)
	}
	return Settings{}, fmt.Errorf("photos configuration: invalid PHOTOS_DRIVER")
}

func fromBucket(getenv func(string) string) (Settings, error) {
	cfg := Config{
		AccountID:   strings.TrimSpace(getenv("R2_ACCOUNT_ID")),
		Bucket:      strings.TrimSpace(getenv("PHOTOS_R2_BUCKET")),
		AccessKeyID: strings.TrimSpace(getenv("PHOTOS_R2_ACCESS_KEY_ID")),
		SecretKey:   strings.TrimSpace(getenv("PHOTOS_R2_SECRET_ACCESS_KEY")),
	}
	keys := strings.TrimSpace(getenv("PHOTO_AGE_IDENTITIES"))
	var missing []string
	for name, v := range map[string]string{
		"R2_ACCOUNT_ID": cfg.AccountID, "PHOTOS_R2_BUCKET": cfg.Bucket, "PHOTOS_R2_ACCESS_KEY_ID": cfg.AccessKeyID,
		"PHOTOS_R2_SECRET_ACCESS_KEY": cfg.SecretKey, "PHOTO_AGE_IDENTITIES": keys,
	} {
		if v == "" {
			missing = append(missing, name)
		}
	}
	if len(missing) > 0 {
		sort.Strings(missing)
		return Settings{Note: "fotos en la base: falta " + strings.Join(missing, ", ")}, nil
	}
	ids, err := ParseIdentities(keys)
	if err != nil {
		return Settings{}, fmt.Errorf("photos configuration: invalid PHOTO_AGE_IDENTITIES")
	}
	cfg.Identities = ids
	return Settings{Config: cfg, Enabled: true}, nil
}

func fromMemory(getenv func(string) string) (Settings, error) {
	if !isLocalOrigin(getenv("FRONTEND_ORIGIN")) {
		return Settings{}, fmt.Errorf("photos configuration: PHOTOS_DRIVER=memory is only for a localhost FRONTEND_ORIGIN")
	}
	cfg := Config{Memory: true}
	if keys := strings.TrimSpace(getenv("PHOTO_AGE_IDENTITIES")); keys != "" {
		ids, err := ParseIdentities(keys)
		if err != nil {
			return Settings{}, fmt.Errorf("photos configuration: invalid PHOTO_AGE_IDENTITIES")
		}
		cfg.Identities = ids
	} else {
		id, err := age.GenerateX25519Identity()
		if err != nil {
			return Settings{}, fmt.Errorf("photos configuration: could not make a key")
		}
		cfg.Identities = []*age.X25519Identity{id}
	}
	return Settings{Config: cfg, Enabled: true}, nil
}

// isLocalOrigin is true for http(s)://localhost and 127.0.0.1: the guard of the memory driver, like the fake payments one.
func isLocalOrigin(origin string) bool {
	u, err := url.Parse(strings.TrimSpace(origin))
	if err != nil {
		return false
	}
	h := u.Hostname()
	return h == "localhost" || h == "127.0.0.1"
}

// Open builds the store and the service of an enabled configuration. db is where Discard queues.
func (c Config) Open(db Execer) (*Service, objectstore.Store, error) {
	var store objectstore.Store
	if c.Memory {
		store = objectstore.NewMemoryStore()
	} else {
		r2, err := objectstore.NewR2(c.AccountID, c.AccessKeyID, c.SecretKey, c.Bucket,
			objectstore.RetryPolicy{Tries: 1, Wait: time.Second})
		if err != nil {
			return nil, nil, fmt.Errorf("photos configuration: could not prepare the storage")
		}
		store = r2
	}
	return NewService(store, db, c.Identities), store, nil
}
