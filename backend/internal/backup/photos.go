package backup

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/Ulisesgtz/medic-track/backend/internal/objectstore"
)

// The photos (specs/084) are not in the database dump: they live encrypted in their own bucket. This step of the backup service
// copies that bucket, as it is (the objects are already encrypted), to `photos/<env>/p/<uuid>` of the backups bucket, and keeps
// the copy of a photo that was deleted for 183 days (what the oldest monthly copy of the database lasts), so restoring any copy of
// the database finds the photos it names. It never touches `<env>/…dump.age`, and the retention of the dumps never touches
// `photos/`.

// PhotoRetentionDays is how long the copy of a deleted photo is kept.
const PhotoRetentionDays = 183

// PhotoPrefix is where the copies of the photos of an environment live in the backups bucket.
func PhotoPrefix(env string) string { return "photos/" + env + "/" }

// photoSource is the prefix of the photos in their own bucket.
const photoSource = "p/"

// PhotoCopy is what is remembered of one photo: when it was copied and since when it no longer exists in the photos bucket.
type PhotoCopy struct {
	CopiedAt     time.Time
	MissingSince *time.Time
}

// PhotoCopies is the memory of the step (the table photo_backup_copies).
type PhotoCopies interface {
	Known(ctx context.Context) (map[string]PhotoCopy, error)
	MarkCopied(ctx context.Context, key string, at time.Time) error
	// MarkRecopied moves the copy date of a row that stays: the copy was overwritten.
	MarkRecopied(ctx context.Context, key string, at time.Time) error
	MarkMissing(ctx context.Context, key string, at time.Time) error
	Forget(ctx context.Context, key string) error
	// InUse lists the photo objects the database names (consultations, vaccine card photos and medicine cabinet).
	InUse(ctx context.Context) ([]string, error)
}

// PhotoCopier copies the photos bucket to the backups bucket. Source is read-only (its own token); Dest is the backups bucket.
type PhotoCopier struct {
	Env      string
	Source   objectstore.Store
	Dest     objectstore.Store
	Copies   PhotoCopies
	Reporter *Reporter
	Now      func() time.Time
	// RecopyBefore, when set, copies again (overwriting) every live photo copied before that moment, keeping its row: used after
	// rotating the photo key so the copies carry the new one without losing the inventory that retires them (RESPALDOS.md).
	RecopyBefore time.Time
}

// PhotoResult is what one run did, in counts.
type PhotoResult struct {
	Copied, Recopied, Missing, Deleted, Failed int
}

// CopyPhotos makes the copy and applies the 183 days. A photo that cannot be copied is counted and tried again the next day; the
// run reports one fixed failure at the end. If the photos bucket cannot be listed nothing is marked as missing: a failed listing
// is not an empty bucket.
func (c *PhotoCopier) CopyPhotos(ctx context.Context) (PhotoResult, error) {
	var res PhotoResult
	fail := func() (PhotoResult, error) {
		c.Reporter.Report(ctx, FailPhotos)
		return res, stepErr(FailPhotos, fmt.Errorf("the photos were not copied"))
	}
	listed, err := c.Source.List(ctx, photoSource)
	if err != nil {
		return fail()
	}
	known, err := c.Copies.Known(ctx)
	if err != nil {
		return fail()
	}
	clock := time.Now
	if c.Now != nil {
		clock = c.Now
	}
	now := clock()
	present := make(map[string]bool, len(listed))
	for _, o := range listed {
		present[o.Key] = true
		c.copyNew(ctx, o.Key, known, now, &res)
	}
	for key, prev := range known {
		if !present[key] {
			c.retire(ctx, key, prev, now, &res)
		}
	}
	if res.Failed > 0 {
		return fail()
	}
	return res, nil
}

// copyNew copies a photo of the bucket that was never copied, or says a missing one is back.
func (c *PhotoCopier) copyNew(ctx context.Context, key string, known map[string]PhotoCopy, now time.Time, res *PhotoResult) {
	prev, seen := known[key]
	switch {
	case !seen:
		if err := c.copyOne(ctx, key, now); err != nil {
			res.Failed++
			return
		}
		res.Copied++
	case prev.MissingSince == nil && c.needsRecopy(prev):
		if err := objectstore.Copy(ctx, c.Dest, c.Source, key, PhotoPrefix(c.Env)+key); err != nil {
			res.Failed++
			return
		}
		if err := c.Copies.MarkRecopied(ctx, key, now); err != nil {
			res.Failed++
			return
		}
		res.Recopied++
	case prev.MissingSince != nil:
		// It is in the photos bucket again (a restore): it is not missing any more.
		if err := c.Copies.MarkCopied(ctx, key, prev.CopiedAt); err != nil {
			res.Failed++
		}
	}
}

// retire handles a copied photo that is no longer in the photos bucket: it is marked missing the first time and its copy goes
// once it has been missing for more than PhotoRetentionDays.
func (c *PhotoCopier) retire(ctx context.Context, key string, prev PhotoCopy, now time.Time, res *PhotoResult) {
	if prev.MissingSince == nil {
		if err := c.Copies.MarkMissing(ctx, key, now); err != nil {
			res.Failed++
			return
		}
		res.Missing++
		return
	}
	if now.Sub(*prev.MissingSince) <= PhotoRetentionDays*24*time.Hour {
		return
	}
	if err := c.Dest.Delete(ctx, PhotoPrefix(c.Env)+key); err != nil {
		res.Failed++
		return
	}
	if err := c.Copies.Forget(ctx, key); err != nil {
		res.Failed++
		return
	}
	res.Deleted++
}

func (c *PhotoCopier) copyOne(ctx context.Context, key string, now time.Time) error {
	if err := objectstore.Copy(ctx, c.Dest, c.Source, key, PhotoPrefix(c.Env)+key); err != nil {
		return err
	}
	return c.Copies.MarkCopied(ctx, key, now)
}

// RestoreResult is what restoring the photos did, in counts.
type RestoreResult struct {
	// InUse photos the restored database names; Present were already in the photos bucket; Restored were (or, without applying,
	// would be) copied back; NoCopy have no copy in the backups bucket; Failed could not be copied.
	InUse, Present, Restored, NoCopy, Failed int
}

// PhotoRestorer puts back in the photos bucket what the restored database names and the bucket lacks, from the copy in the backups
// bucket. The owner runs it from their own computer after restoring the database (RESPALDOS.md).
type PhotoRestorer struct {
	Env    string
	Photos objectstore.Store // the photos bucket (read and write)
	Backup objectstore.Store // the backups bucket
	Copies PhotoCopies       // only InUse is used: the restored database
}

// Restore recovers what is missing; without apply it only counts.
func (r *PhotoRestorer) Restore(ctx context.Context, apply bool) (RestoreResult, error) {
	var res RestoreResult
	names, err := r.Copies.InUse(ctx)
	if err != nil {
		return res, fmt.Errorf("reading the photos the database names")
	}
	for _, key := range names {
		if ctx.Err() != nil {
			return res, ctx.Err()
		}
		res.InUse++
		switch r.restoreOne(ctx, key, apply) {
		case restorePresent:
			res.Present++
		case restoreDone:
			res.Restored++
		case restoreNoCopy:
			res.NoCopy++
		default:
			res.Failed++
		}
	}
	return res, nil
}

type restoreOutcome int

const (
	restorePresent restoreOutcome = iota
	restoreDone
	restoreNoCopy
	restoreFailed
)

// restoreOne looks for a photo in the photos bucket and, if it is not there, in the copies.
func (r *PhotoRestorer) restoreOne(ctx context.Context, key string, apply bool) restoreOutcome {
	_, err := r.Photos.Stat(ctx, key)
	if err == nil {
		return restorePresent
	}
	if !errors.Is(err, objectstore.ErrNotFound) {
		return restoreFailed
	}
	copyKey := PhotoPrefix(r.Env) + key
	if _, err := r.Backup.Stat(ctx, copyKey); err != nil {
		if errors.Is(err, objectstore.ErrNotFound) {
			return restoreNoCopy
		}
		return restoreFailed
	}
	if apply {
		if err := objectstore.Copy(ctx, r.Photos, r.Backup, copyKey, key); err != nil {
			return restoreFailed
		}
	}
	return restoreDone
}

// PhotoRepository is PhotoCopies over the database.
type PhotoRepository struct {
	pool *pgxpool.Pool
}

// NewPhotoRepository works on pool.
func NewPhotoRepository(pool *pgxpool.Pool) *PhotoRepository { return &PhotoRepository{pool: pool} }

func (r *PhotoRepository) Known(ctx context.Context) (map[string]PhotoCopy, error) {
	rows, err := r.pool.Query(ctx, `SELECT object_key, copied_at, missing_since FROM photo_backup_copies`)
	if err != nil {
		return nil, fmt.Errorf("reading the copied photos: %w", err)
	}
	defer rows.Close()
	out := map[string]PhotoCopy{}
	for rows.Next() {
		var key string
		var c PhotoCopy
		if err := rows.Scan(&key, &c.CopiedAt, &c.MissingSince); err != nil {
			return nil, fmt.Errorf("reading the copied photos: %w", err)
		}
		out[key] = c
	}
	return out, rows.Err()
}

func (r *PhotoRepository) MarkCopied(ctx context.Context, key string, at time.Time) error {
	return r.exec(ctx, "recording a copied photo", `
		INSERT INTO photo_backup_copies (object_key, copied_at) VALUES ($1, $2)
		ON CONFLICT (object_key) DO UPDATE SET missing_since = NULL`, key, at)
}

func (r *PhotoRepository) MarkRecopied(ctx context.Context, key string, at time.Time) error {
	return r.exec(ctx, "recording a recopied photo", `UPDATE photo_backup_copies SET copied_at = $2 WHERE object_key = $1`, key, at)
}

func (r *PhotoRepository) MarkMissing(ctx context.Context, key string, at time.Time) error {
	return r.exec(ctx, "marking a photo as missing", `UPDATE photo_backup_copies SET missing_since = $2 WHERE object_key = $1 AND missing_since IS NULL`, key, at)
}

func (r *PhotoRepository) Forget(ctx context.Context, key string) error {
	return r.exec(ctx, "forgetting a photo", `DELETE FROM photo_backup_copies WHERE object_key = $1`, key)
}

func (r *PhotoRepository) exec(ctx context.Context, what, sql string, args ...any) error {
	if _, err := r.pool.Exec(ctx, sql, args...); err != nil {
		return fmt.Errorf("%s: %w", what, err)
	}
	return nil
}

func (r *PhotoRepository) InUse(ctx context.Context) ([]string, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT photo_object FROM consultations WHERE photo_object IS NOT NULL
		UNION SELECT photo_object FROM vaccine_card_photos WHERE photo_object IS NOT NULL
		UNION SELECT photo_object FROM medicine_cabinet_items WHERE photo_object IS NOT NULL
		UNION SELECT photo_object FROM document_files
		ORDER BY 1`)
	if err != nil {
		return nil, fmt.Errorf("reading the photos in use: %w", err)
	}
	defer rows.Close()
	var out []string
	for rows.Next() {
		var key string
		if err := rows.Scan(&key); err != nil {
			return nil, fmt.Errorf("reading the photos in use: %w", err)
		}
		out = append(out, key)
	}
	return out, rows.Err()
}

// PhotosConfig is how the backup service reaches the photos bucket: read-only (its own token) for the daily copy.
type PhotosConfig struct {
	Bucket      string
	AccessKeyID string
	SecretKey   string
}

// Available says the copy of the photos is configured.
func (c PhotosConfig) Available() bool {
	return c.Bucket != "" && c.AccessKeyID != "" && c.SecretKey != ""
}

// LoadPhotosConfig reads PHOTOS_SOURCE_BUCKET, PHOTOS_READ_ACCESS_KEY_ID and PHOTOS_READ_SECRET_ACCESS_KEY. Without any of them
// the copy of the photos is not made (the note says what is missing, never a value); with only some of them, the same.
func LoadPhotosConfig(getenv func(string) string) (cfg PhotosConfig, note string) {
	cfg = PhotosConfig{
		Bucket:      strings.TrimSpace(getenv("PHOTOS_SOURCE_BUCKET")),
		AccessKeyID: strings.TrimSpace(getenv("PHOTOS_READ_ACCESS_KEY_ID")),
		SecretKey:   strings.TrimSpace(getenv("PHOTOS_READ_SECRET_ACCESS_KEY")),
	}
	if cfg.Available() {
		return cfg, ""
	}
	var missing []string
	for _, p := range []struct{ name, v string }{
		{"PHOTOS_READ_ACCESS_KEY_ID", cfg.AccessKeyID}, {"PHOTOS_READ_SECRET_ACCESS_KEY", cfg.SecretKey}, {"PHOTOS_SOURCE_BUCKET", cfg.Bucket},
	} {
		if p.v == "" {
			missing = append(missing, p.name)
		}
	}
	return PhotosConfig{}, "fotos sin copia: falta " + strings.Join(missing, ", ")
}

// needsRecopy says a live copy is older than RecopyBefore (so it must be overwritten).
func (c *PhotoCopier) needsRecopy(prev PhotoCopy) bool {
	return !c.RecopyBefore.IsZero() && prev.CopiedAt.Before(c.RecopyBefore)
}
