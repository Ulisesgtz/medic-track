# PediTrack images. Built by Railway from this folder (root directory "backend"); see DEPLOY.md.
#
# One Dockerfile, two images. Railway ignores RAILWAY_DOCKERFILE_PATH (verified 2026-12-01) and "Config as Code" is
# deprecated, so a second service cannot point at another Dockerfile (it always built this one, the API). Instead Railway
# passes each service variable as a build arg to a declared ARG: the backup service (specs/069, RESPALDOS.md) sets
# PEDITRACK_IMAGE=backup, the API sets nothing and gets the default. BuildKit only builds the stages the chosen image needs.
# An invalid value fails the build (FROM an unknown stage).
ARG PEDITRACK_IMAGE=api

FROM golang:1.27-alpine AS build-base
WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
COPY . .

FROM build-base AS build-api
# Static binary: the runtime image has no C library.
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /out/api ./cmd/api

FROM build-base AS build-backup
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /out/backup ./cmd/backup

# The API. Distroless: just the binary and CA certificates (it calls Clerk and the push services over HTTPS).
FROM gcr.io/distroless/static-debian12:nonroot AS api
COPY --from=build-api /out/api /api
USER nonroot
# The API listens on $PORT, which Railway sets.
ENTRYPOINT ["/api"]

# The backups. It needs pg_dump/pg_restore of the SAME major version as the database and its own PostgreSQL for the weekly
# restore check, so the runtime image is postgres, not distroless.
FROM postgres:18-alpine AS backup
COPY --from=build-backup /out/backup /usr/local/bin/backup
# initdb refuses to run as root; the image's own `postgres` user owns nothing of the data here (every run starts empty).
USER postgres
ENTRYPOINT ["backup"]
CMD ["run"]

FROM ${PEDITRACK_IMAGE}
