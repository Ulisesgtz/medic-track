// Package objectstore is the client of the S3-compatible storage (Cloudflare R2) shared by the backups (specs/069) and the
// encrypted photos (specs/084). Its messages are fixed: the storage's own text, names of objects and credentials never come back
// in an error.
package objectstore

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"
	"sort"
	"time"

	"github.com/minio/minio-go/v7"
	"github.com/minio/minio-go/v7/pkg/credentials"
)

// Object is one object in the storage.
type Object struct {
	Key      string
	Size     int64
	Modified time.Time // when it was last written; zero when the storage did not say
}

// ErrNotFound is what a store answers for a key it does not have.
var ErrNotFound = errors.New("object not found")

// PutOptions are the optional parts of an upload.
type PutOptions struct {
	Metadata map[string]string
}

// PutOption changes how an object is uploaded.
type PutOption func(*PutOptions)

// WithMetadata stores user metadata with the object.
func WithMetadata(m map[string]string) PutOption {
	return func(o *PutOptions) { o.Metadata = m }
}

// Store is a bucket (Cloudflare R2; MemoryStore in tests).
type Store interface {
	// Put uploads r under key. size is the exact length, or -1 to stream it (multipart). A failed upload leaves no object.
	Put(ctx context.Context, key string, r io.Reader, size int64, opts ...PutOption) error
	// Get opens an object; a missing one is ErrNotFound.
	Get(ctx context.Context, key string) (io.ReadCloser, error)
	// Stat answers the size of an object; a missing one is ErrNotFound.
	Stat(ctx context.Context, key string) (Object, error)
	// List returns the objects under prefix, sorted by key.
	List(ctx context.Context, prefix string) ([]Object, error)
	Delete(ctx context.Context, key string) error
}

// Copy copies an object from src to dst as it is (no decryption: what is stored encrypted stays so).
func Copy(ctx context.Context, dst, src Store, srcKey, dstKey string) error {
	info, err := src.Stat(ctx, srcKey)
	if err != nil {
		return err
	}
	r, err := src.Get(ctx, srcKey)
	if err != nil {
		return err
	}
	defer r.Close()
	return dst.Put(ctx, dstKey, r, info.Size)
}

// R2Endpoint is the S3-compatible address of an account's R2.
func R2Endpoint(accountID string) string {
	return accountID + ".r2.cloudflarestorage.com"
}

// RetryPolicy is how many times a download tries and the wait between tries.
type RetryPolicy struct {
	Tries int
	Wait  time.Duration
}

// R2 talks to Cloudflare R2 through its S3-compatible API. The credentials are a token limited to the bucket.
type R2 struct {
	client *minio.Client
	bucket string
	policy RetryPolicy
}

// NewR2 builds the client; it makes no request.
func NewR2(accountID, accessKey, secret, bucket string, policy RetryPolicy) (*R2, error) {
	return newS3(R2Endpoint(accountID), accessKey, secret, bucket, policy, nil)
}

// newS3 talks to any S3-compatible endpoint (R2 in production, a local fake in tests).
// Always over https; transport is nil in production (the default one).
func newS3(endpoint, accessKey, secret, bucket string, policy RetryPolicy, transport http.RoundTripper) (*R2, error) {
	client, err := minio.New(endpoint, &minio.Options{
		Creds:     credentials.NewStaticV4(accessKey, secret, ""),
		Secure:    true,
		Region:    "auto",
		Transport: transport,
	})
	if err != nil {
		return nil, fmt.Errorf("building the storage client")
	}
	if policy.Tries < 1 {
		policy.Tries = 1
	}
	return &R2{client: client, bucket: bucket, policy: policy}, nil
}

// Put uploads r (multipart when size is -1; the object only exists once the upload finished).
func (s *R2) Put(ctx context.Context, key string, r io.Reader, size int64, opts ...PutOption) error {
	var o PutOptions
	for _, f := range opts {
		f(&o)
	}
	po := minio.PutObjectOptions{ContentType: "application/octet-stream", UserMetadata: o.Metadata}
	if size < 0 {
		po.PartSize = 16 << 20
	}
	if _, err := s.client.PutObject(ctx, s.bucket, key, r, size, po); err != nil {
		return fmt.Errorf("uploading an object")
	}
	return nil
}

// Get opens an object for reading, trying again a few times on a failure to reach it; a missing object is ErrNotFound.
func (s *R2) Get(ctx context.Context, key string) (io.ReadCloser, error) {
	for i := 0; i < s.policy.Tries; i++ {
		obj, err := s.client.GetObject(ctx, s.bucket, key, minio.GetObjectOptions{})
		if err == nil {
			if _, err = obj.Stat(); err == nil {
				return obj, nil
			}
			_ = obj.Close()
		}
		if isMissing(err) {
			return nil, ErrNotFound
		}
		if !Sleep(ctx, s.policy.Wait) {
			break
		}
	}
	return nil, fmt.Errorf("downloading an object")
}

// Stat answers the size of an object.
func (s *R2) Stat(ctx context.Context, key string) (Object, error) {
	info, err := s.client.StatObject(ctx, s.bucket, key, minio.StatObjectOptions{})
	if err != nil {
		if isMissing(err) {
			return Object{}, ErrNotFound
		}
		return Object{}, fmt.Errorf("reading an object")
	}
	return Object{Key: key, Size: info.Size}, nil
}

// List lists the objects under prefix.
func (s *R2) List(ctx context.Context, prefix string) ([]Object, error) {
	var out []Object
	for o := range s.client.ListObjects(ctx, s.bucket, minio.ListObjectsOptions{Prefix: prefix, Recursive: true}) {
		if o.Err != nil {
			return nil, fmt.Errorf("listing the objects")
		}
		out = append(out, Object{Key: o.Key, Size: o.Size, Modified: o.LastModified})
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Key < out[j].Key })
	return out, nil
}

// Delete removes an object (one that is already gone is not an error).
func (s *R2) Delete(ctx context.Context, key string) error {
	if err := s.client.RemoveObject(ctx, s.bucket, key, minio.RemoveObjectOptions{}); err != nil {
		return fmt.Errorf("removing an object")
	}
	return nil
}

func isMissing(err error) bool {
	if err == nil {
		return false
	}
	resp := minio.ToErrorResponse(err)
	return resp.Code == "NoSuchKey" || resp.Code == "NotFound" || resp.StatusCode == http.StatusNotFound
}

// Sleep waits d and says true, or says false as soon as ctx ends.
func Sleep(ctx context.Context, d time.Duration) bool {
	t := time.NewTimer(d)
	defer t.Stop()
	select {
	case <-ctx.Done():
		return false
	case <-t.C:
		return true
	}
}
