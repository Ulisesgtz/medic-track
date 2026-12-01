package photos

// UnavailableBody is the 503 answer when the bucket did not respond while saving or reading a photo (specs/084, FR-010). The
// message is fixed: nothing of the request, the object or the storage's own error goes in it (it is what error_logs records).
func UnavailableBody() map[string]string {
	return map[string]string{
		"error":   "photo_storage_unavailable",
		"message": "The photo storage did not respond; nothing was saved",
	}
}

// UnavailableDoc documents UnavailableBody for the API docs.
type UnavailableDoc struct {
	Error   string `json:"error" example:"photo_storage_unavailable"`
	Message string `json:"message" example:"The photo storage did not respond; nothing was saved"`
} // @name PhotoStorageUnavailableResponse
