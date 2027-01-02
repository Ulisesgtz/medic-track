// Command api runs the PediTrack backend HTTP server.
//
//	@title			PediTrack API
//	@version		1.0
//	@description	Backend API for account/children signup and the país/estado catalog.
//	@description	See contracts/post-accounts.md and contracts/get-catalog.md under
//	@description	specs/001-registro-cuenta-usuario/ for the source-of-truth prose contracts.
//	@securityDefinitions.apikey	ClerkSession
//	@in							header
//	@name						Authorization
//	@description				Clerk session token, sent as "Bearer <token>".
//	@securityDefinitions.apikey	DeviceCredential
//	@in							header
//	@name						Authorization
//	@description				A child's phone credential (specs/047), sent as "Device <credential>" (never "Bearer").
//	@securityDefinitions.apikey	OpsKey
//	@in							header
//	@name						Authorization
//	@description				Operation key (OPS_API_KEY), sent as "Bearer <key>"; only for the team that runs the service.
//	@BasePath		/
package main

import (
	"context"
	"log"
	"net/http"
	"os"
	"os/signal"
	"strconv"
	"strings"
	"syscall"
	"time"

	"github.com/google/uuid"
	httpSwagger "github.com/swaggo/http-swagger/v2"

	"github.com/Ulisesgtz/medic-track/backend/internal/access"
	"github.com/Ulisesgtz/medic-track/backend/internal/account"
	"github.com/Ulisesgtz/medic-track/backend/internal/accountdeletion"
	"github.com/Ulisesgtz/medic-track/backend/internal/appointment"
	"github.com/Ulisesgtz/medic-track/backend/internal/authmw"
	"github.com/Ulisesgtz/medic-track/backend/internal/backup"
	"github.com/Ulisesgtz/medic-track/backend/internal/cabinet"
	"github.com/Ulisesgtz/medic-track/backend/internal/doctorlink"
	"github.com/Ulisesgtz/medic-track/backend/internal/doctors"
	"github.com/Ulisesgtz/medic-track/backend/internal/documents"
	"github.com/Ulisesgtz/medic-track/backend/internal/catalog"
	"github.com/Ulisesgtz/medic-track/backend/internal/childdevice"
	"github.com/Ulisesgtz/medic-track/backend/internal/childmerge"
	"github.com/Ulisesgtz/medic-track/backend/internal/childprofile"
	"github.com/Ulisesgtz/medic-track/backend/internal/childrecord"
	"github.com/Ulisesgtz/medic-track/backend/internal/clienterror"
	"github.com/Ulisesgtz/medic-track/backend/internal/consultation"
	"github.com/Ulisesgtz/medic-track/backend/internal/dataexport"
	_ "github.com/Ulisesgtz/medic-track/backend/internal/docs"
	"github.com/Ulisesgtz/medic-track/backend/internal/errordigest"
	"github.com/Ulisesgtz/medic-track/backend/internal/errorlog"
	"github.com/Ulisesgtz/medic-track/backend/internal/family"
	"github.com/Ulisesgtz/medic-track/backend/internal/growth"
	"github.com/Ulisesgtz/medic-track/backend/internal/health"
	"github.com/Ulisesgtz/medic-track/backend/internal/historyexport"
	"github.com/Ulisesgtz/medic-track/backend/internal/httpx"
	"github.com/Ulisesgtz/medic-track/backend/internal/illnesslog"
	"github.com/Ulisesgtz/medic-track/backend/internal/jobreport"
	"github.com/Ulisesgtz/medic-track/backend/internal/legal"
	"github.com/Ulisesgtz/medic-track/backend/internal/mailer"
	"github.com/Ulisesgtz/medic-track/backend/internal/migrate"
	"github.com/Ulisesgtz/medic-track/backend/internal/objectstore"
	"github.com/Ulisesgtz/medic-track/backend/internal/ops"
	"github.com/Ulisesgtz/medic-track/backend/internal/ownership"
	"github.com/Ulisesgtz/medic-track/backend/internal/payments"
	"github.com/Ulisesgtz/medic-track/backend/internal/photos"
	"github.com/Ulisesgtz/medic-track/backend/internal/platform"
	"github.com/Ulisesgtz/medic-track/backend/internal/ratelimit"
	"github.com/Ulisesgtz/medic-track/backend/internal/reminder"
	"github.com/Ulisesgtz/medic-track/backend/internal/retention"
	"github.com/Ulisesgtz/medic-track/backend/internal/server"
	"github.com/Ulisesgtz/medic-track/backend/internal/supplement"
	"github.com/Ulisesgtz/medic-track/backend/internal/vaccination"
	"github.com/Ulisesgtz/medic-track/backend/migrations"
)

func main() {
	// Cancelled on SIGINT/SIGTERM: stops the reminder scheduler and shuts the server down gracefully.
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	clerkSecretKey := os.Getenv("CLERK_SECRET_KEY")
	if clerkSecretKey == "" {
		log.Fatal("CLERK_SECRET_KEY is not set")
	}
	// 10 s instead of the SDK's 5 s: Clerk's dev instance answers slower than that under load (signups failed with 500).
	account.ConfigureClerk(clerkSecretKey, 10*time.Second)

	// The Terms and the privacy notice travel in the binary (specs/111). A broken catalog, or a text in force that no lawyer has
	// reviewed outside a test environment, does not start: the previous version keeps serving. Checked before migrating.
	legalCatalog, err := legal.LoadEmbedded()
	if err != nil {
		log.Fatalf("legal: %v", err)
	}
	if err := legal.CheckDrafts(legalCatalog, os.Getenv("LEGAL_ALLOW_DRAFTS"), server.IsLocalOrigin(os.Getenv("FRONTEND_ORIGIN"))); err != nil {
		log.Fatalf("legal: %v", err)
	}

	pool, err := platform.NewPostgresPool(ctx)
	if err != nil {
		log.Fatalf("connecting to database: %v", err)
	}
	defer pool.Close()

	// The schema is brought up to date before anything else starts (specs/091): one copy migrates under a lock, the others
	// wait and find nothing left. If a migration fails the process ends, so Railway keeps the previous version running.
	lockTimeout, err := migrate.LockTimeoutFromEnv(os.Getenv)
	if err != nil {
		// The message names the variable, never its value.
		log.Fatal("migraciones: MIGRATE_LOCK_TIMEOUT debe ser una duración positiva, como 2m o 90s")
	}
	if err := migrate.Up(ctx, pool, migrations.FS, migrate.Options{LockTimeout: lockTimeout, Log: log.Printf}); err != nil {
		migrate.ReportStartupFailure(ctx, pool, err)
		log.Printf("migraciones: %s", migrate.SafeMessage(err))
		pool.Close()
		os.Exit(1)
	}

	errorLogRepo := errorlog.NewRepository(pool)
	responder := httpx.NewResponder(errorLogRepo)

	catalogRepo := catalog.NewRepository(pool)
	catalogHandler := catalog.NewHandler(catalogRepo, responder)

	accountRepo := account.NewRepository(pool)
	accountService := account.NewService(accountRepo)
	accountHandler := account.NewHandler(accountService, responder)

	// The photos of the prescriptions, the vaccination card and the medicine cabinet live encrypted in a bucket when it is
	// configured (specs/084); without it they stay in the database as before, and the console says what is missing (never a value).
	photoSettings, err := photos.LoadConfig(os.Getenv)
	if err != nil {
		log.Fatalf("photos: %v", err)
	}
	var photoService *photos.Service
	var photoControl *photos.MemoryControl
	if photoSettings.Enabled {
		var photoStore objectstore.Store
		if photoService, photoStore, err = photoSettings.Config.Open(pool); err != nil {
			log.Fatalf("photos: %v", err)
		}
		photoControl = photos.NewMemoryControl(photoStore, responder)
		log.Printf("fotos cifradas en el bucket: %s", photoSettings.Config)
		photoReporter := jobreport.New(errorLogRepo, "photos")
		// specs/114: the most the whole app sends to the bucket in a UTC day. PHOTO_UPLOAD_GB_PER_DAY=0 turns the cap off.
		photoService.WithDailyLimit(int64(envInt("PHOTO_UPLOAD_GB_PER_DAY", 50))<<30, photoReporter)
		go (&photos.Deleter{Pool: pool, Store: photoStore, Reporter: photoReporter}).Run(ctx, photos.DeleterInterval)
		go (&photos.Sweeper{Pool: pool, Store: photoStore, Reporter: photoReporter}).Run(ctx, photos.SweepInterval)
	} else {
		log.Print(photoSettings.Note)
	}

	consultationRepo := consultation.NewRepository(pool).WithPhotos(photoService)
	consultationService := consultation.NewService(consultationRepo)
	consultationHandler := consultation.NewHandler(consultationService, responder)

	// The access of a child's own phone (specs/047): the plan and the cap of phones are decided by the repository, under a lock.
	childDeviceHandler := childdevice.NewHandler(childdevice.NewService(childdevice.NewRepository(pool)), responder)

	// Supplement routines (specs/033): the plan and the cap of active routines are decided by the repository, under a lock.
	supplementRepo := supplement.NewRepository(pool)
	supplementHandler := supplement.NewHandler(supplement.NewService(supplementRepo), responder)
	// The planner keeps every active routine's doses generated ahead (it only adds; what fails goes to error_logs as job:supplements).
	go supplement.RunPlanner(ctx, supplementRepo, jobreport.New(errorLogRepo, "supplements"), supplement.PlannerInterval)

	// The next appointment of a consultation (specs/033, part 2): plan and one-scheduled-per-consultation under the owner's lock.
	appointmentHandler := appointment.NewHandler(appointment.NewService(appointment.NewRepository(pool)), responder)
	// The child's vaccination card (specs/046): the doses a parent records by hand and the photos of the paper card.
	vaccinationRepo := vaccination.NewRepository(pool).WithPhotos(photoService)
	vaccinationHandler := vaccination.NewHandler(vaccination.NewService(vaccinationRepo), responder)
	// The growth record (specs/063). The WHO curves are drawn only with WHO_GROWTH_REFERENCE_ENABLED=true: WHO's terms ask for
	// written permission before using its tables in a paid product (specs/063, research R1).
	growthService := growth.NewService(growth.NewRepository(pool))
	growthService.SetReferenceEnabled(os.Getenv("WHO_GROWTH_REFERENCE_ENABLED") == "true")
	growthHandler := growth.NewHandler(growthService, responder)
	// The illness log of a child and of the person (specs/082).
	illnessLogHandler := illnesslog.NewHandler(illnesslog.NewService(illnesslog.NewRepository(pool)), responder)
	// The documents and studies of a child and of the person (specs/103). They need the bucket and its key (the links are sealed with
	// it too): without them the routes answer 503. The files that waited too long for their document are dropped every 10 minutes
	// (job:documents).
	documentRepo := documents.NewRepository(pool).WithPhotos(photoService)
	documentsHandler := documents.NewHandler(documents.NewService(documentRepo), responder)
	go documents.RunExpiry(ctx, documentRepo, jobreport.New(errorLogRepo, "documents"), documents.ExpiryInterval)
	// The child's record sheet (specs/073); the PDF's cover reads it too.
	childRecordRepo := childrecord.NewRepository(pool)
	childRecordHandler := childrecord.NewHandler(childRecordRepo, responder)
	// Joining the person's own child with the family's (specs/074).
	childMergeHandler := childmerge.NewHandler(childmerge.NewRepository(pool), responder)
	// Correcting a child's own data (specs/064).
	childProfileHandler := childprofile.NewHandler(childprofile.NewService(childprofile.NewRepository(pool)), responder)
	// The doctor's read-only link (specs/105): the plan is asked of the consultation repository (the one rule of the paid plan); the
	// view reads with the same readers the family's screens use, never the photos.
	doctorLinkHandler := doctorlink.NewHandler(doctorlink.NewRepository(pool, consultationRepo),
		doctorlink.NewViewer(pool, consultationRepo, childRecordRepo, vaccinationRepo, growth.NewRepository(pool)), responder)
	// The history's PDF (specs/050): one read-only answer with everything the document shows; the PDF is made on the phone.
	historyExportHandler := historyexport.NewHandler(historyexport.NewService(historyexport.NewRepository(pool), consultationRepo, vaccinationRepo).WithRecords(childRecordRepo).WithIllnessLog(illnesslog.NewRepository(pool)), responder)

	// Sharing with the family (specs/032): who can accept an invitation is decided by the session's verified e-mail.
	familyService := family.NewService(family.NewRepository(pool), access.NewRepository(pool), family.EmailFunc(func(ctx context.Context, clerkUserID string) (string, error) {
		email, err := account.VerifiedEmail(ctx, clerkUserID)
		if account.IsEmailNotVerified(err) {
			return "", family.ErrEmailNotVerified
		}
		return email, err
	}))
	familyHandler := family.NewHandler(familyService, responder)

	// The e-mail of the invitations (specs/040) and the daily quota it shares with the weekly digest. Without the provider's key
	// (or MAIL_DRIVER=discard) or without FRONTEND_ORIGIN nothing is e-mailed and the link is copied by hand, as before; the
	// console says which variable is missing and never a value.
	mailConfig := mailer.ConfigFromEnv()
	// mailStopped is closed when the invitations' e-mail queue has been closed after a shutdown.
	var mailStopped chan struct{}
	// One reporter for the quota and the dispatcher, so the failures of the mailer are grouped together.
	mailReporter := jobreport.New(errorLogRepo, "mailer")
	mailQuota := mailer.NewQuota(mailer.NewRepository(pool), mailConfig, mailReporter)
	if mailOrigin := os.Getenv("FRONTEND_ORIGIN"); mailConfig.Available() && mailOrigin != "" {
		dispatcher := family.NewEmailDispatcher(family.NewRepository(pool), mailer.NewSender(mailConfig, nil), mailQuota, mailReporter)
		mailStopped = make(chan struct{})
		go func() { dispatcher.Start(ctx); close(mailStopped) }()
		familyService.SetEmail(family.EmailSettings{
			Dispatcher: dispatcher, From: mailConfig.From, Origin: mailOrigin,
			PerInvitation: mailConfig.PerInvitationPerDay, PerFamily: mailConfig.PerFamilyPerDay,
		})
	} else {
		log.Print("invitation e-mails unavailable: RESEND_API_KEY (or MAIL_DRIVER=discard) and FRONTEND_ORIGIN must be set")
	}

	// Dose reminders (specs/011): without VAPID keys the API still runs, reminders are just unavailable.
	reminderConfig := reminder.ConfigFromEnv()
	reminderService := reminder.NewService(reminder.NewRepository(pool), reminder.NewWebPushSender(reminderConfig, nil), reminderConfig)
	reminderHandler := reminder.NewHandler(reminderService, responder)
	if reminderConfig.Available() {
		// What fails in the ticker also goes to error_logs (specs/018), grouped so a failure that lasts doesn't fill it.
		reminderService.SetReporter(jobreport.New(errorLogRepo, "reminders"))
		go reminderService.RunScheduler(ctx)
	} else {
		log.Printf("reminders unavailable: VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT and REMINDER_ACTION_SECRET must all be set")
	}

	// The log doesn't grow forever (specs/021): once a day what is older than the retention is deleted, by batches; a failure
	// of that job is itself reported to error_logs like any background process's (specs/018).
	retentionConfig := retention.ConfigFromEnv()
	go retention.Run(ctx, errorLogRepo, jobreport.New(errorLogRepo, "error-logs-retention"), retentionConfig)

	// The weekly digest of those errors by e-mail (specs/039): without the provider's key the API still runs, the digest just
	// doesn't (the console says so once, naming the variable and never a value). What fails in it goes to error_logs as
	// job:error-digest.
	digestConfig := errordigest.ConfigFromEnv()
	if digestConfig.Available() {
		digest := errordigest.NewService(errorLogRepo, mailer.NewResendSender(digestConfig.APIKey, nil, ""), errordigest.NewRepository(pool), digestConfig, retentionConfig.Days)
		// specs/069: the digest says when the database was last backed up and checked — only once the backup service exists
		// (BACKUPS_ENABLED=true); until then the API reads nothing of backup_runs.
		if digestConfig.Backups {
			digest.SetBackupStatus(backup.NewRepository(pool))
		}
		digest.SetReporter(jobreport.New(errorLogRepo, "error-digest"))
		digest.SetQuota(mailQuota) // the same daily quota the invitations use: the digest keeps the places they leave
		go digest.Run(ctx)
	} else {
		log.Print(digestConfig.UnavailableReason())
	}

	// The subscription of the full plan with Mercado Pago (specs/045). Without its configuration the charge is "not available": none of
	// its routes exist, /planes keeps the «Pronto» button and a plan is given by hand, as before. The console names what is missing,
	// never a value. PAYMENTS_DRIVER=fake runs everything against an in-memory provider (tests and development only).
	var paymentsHandler *payments.Handler
	var paymentsService *payments.Service
	paymentsConfig := payments.ConfigFromEnv()
	if paymentsConfig.Available() {
		var provider payments.Provider
		var fakeProvider *payments.Fake
		if paymentsConfig.Fake() {
			fakeProvider = payments.NewFake(paymentsConfig.FrontendOrigin)
			provider = fakeProvider
			log.Print("PAYMENTS_DRIVER=fake: the payment provider is simulated and its helper routes are enabled (testing only)")
		} else {
			provider = payments.NewMercadoPago(paymentsConfig.AccessToken, "")
			if paymentsConfig.TestPayerEmail != "" {
				log.Print("MERCADOPAGO_TEST_PAYER_EMAIL is set: every payment is created for that test buyer. Use it only with Mercado Pago TEST credentials, never in production")
			}
		}
		paymentsService = payments.NewService(payments.NewRepository(pool, family.NewRepository(pool)), provider, paymentsConfig)
		paymentsService.SetReporter(jobreport.New(errorLogRepo, "payments"))
		paymentsHandler = payments.NewHandler(paymentsService, responder, paymentsConfig)
		// Grace periods, paid periods and pending subscriptions that run out, and the healing of a lost notice (job:payments).
		go payments.RunSweeper(ctx, paymentsService, payments.SweepInterval)
		if fakeProvider != nil {
			paymentsHandler = paymentsHandler.WithFake(fakeProvider)
		}
	} else {
		log.Printf("cobro no activo: falta %s", strings.Join(paymentsConfig.Missing(), ", "))
	}

	// Deleting an account (specs/070): asking cancels the subscription first (if the charge is configured), the account is
	// paused for 30 days and then, every 10 minutes, the due ones are deleted — the Clerk user, then every row in one
	// transaction — and reported as job:account-deletion when something fails. The e-mails go through the same provider and
	// daily quota as the invitations; without them the deletion works the same, only without e-mails.
	var cancelSubscription func(context.Context, uuid.UUID) error
	if paymentsService != nil {
		cancelSubscription = paymentsService.Cancel
	}
	var deletionMail accountdeletion.Notifier
	if mailConfig.Available() {
		deletionMail = accountdeletion.NewMailer(mailer.NewSender(mailConfig, nil), mailQuota, mailConfig.From)
	} else {
		log.Print("account deletion e-mails unavailable: RESEND_API_KEY (or MAIL_DRIVER=discard) must be set")
	}
	deletionRepo := accountdeletion.NewRepository(pool)
	deletionService := accountdeletion.NewService(deletionRepo, pool, accountdeletion.ClerkAPI{},
		accountdeletion.PaymentsCanceler(pool, cancelSubscription), deletionMail, jobreport.New(errorLogRepo, "account-deletion"))
	go deletionService.RunEvery(ctx, accountdeletion.SweepInterval)

	// Operation queries over error_logs (specs/021): they exist only with a key; without one there is no such route.
	var opsHandler *ops.Handler
	opsKey := os.Getenv("OPS_API_KEY")
	if opsKey != "" {
		opsHandler = ops.NewHandler(errorLogRepo, responder)
	} else {
		log.Printf("operation queries disabled: OPS_API_KEY is not set")
	}

	frontendOrigin := os.Getenv("FRONTEND_ORIGIN")
	if frontendOrigin == "" {
		frontendOrigin = "http://localhost:5173"
	}

	// Requests per minute per client address (specs/037). RATE_LIMIT_PER_MINUTE=0 turns the limit off. TRUSTED_PROXY_HOPS is
	// how many proxies stand in front of the API (Railway = 1; with Cloudflare in front of Railway = 2).
	rateLimit, strictLimit := envInt("RATE_LIMIT_PER_MINUTE", 240), envInt("RATE_LIMIT_STRICT_PER_MINUTE", 20)
	proxyHops := envInt("TRUSTED_PROXY_HOPS", 1)
	var generalMW, strictMW func(http.Handler) http.Handler
	if rateLimit > 0 {
		generalMW = ratelimit.Middleware(ratelimit.New(rateLimit, time.Minute), responder, proxyHops)
	}
	if strictLimit > 0 {
		strictMW = ratelimit.Middleware(ratelimit.New(strictLimit, time.Minute), responder, proxyHops)
	}

	// Limits per signed-in person on what moves files (specs/114), apart from the ones per address. Each variable set to 0
	// turns its own limit off.
	perPerson := func(perHourName string, perHour int, perDayName string, perDay int) func(http.Handler) http.Handler {
		return ratelimit.PerPerson(responder, proxyHops, authmw.ClerkUserIDFromContext, envInt(perHourName, perHour), envInt(perDayName, perDay))
	}
	// The place of an upload is taken first, so a request refused for being one too many at once does not count for the hour.
	uploadMW := ratelimit.Chain(
		ratelimit.AtOnce(responder, proxyHops, authmw.ClerkUserIDFromContext, envInt("UPLOADS_AT_ONCE_PER_PERSON", 3), envInt("UPLOADS_AT_ONCE", 40)),
		perPerson("UPLOADS_PER_HOUR", 120, "UPLOADS_PER_DAY", 400),
	)
	downloadMW := perPerson("FILE_DOWNLOADS_PER_HOUR", 600, "FILE_DOWNLOADS_PER_DAY", 1500)
	exportMW := perPerson("DATA_EXPORTS_PER_HOUR", 3, "DATA_EXPORTS_PER_DAY", 6)

	// The app's own error reports (specs/072): a limit of its own, apart from the strict one, so a flood of them never blocks
	// "Tomada" or the invitations. CLIENT_ERRORS_PER_MINUTE=0 does not register the route at all.
	var clientErrorsHandler *clienterror.Handler
	var clientErrorsMW func(http.Handler) http.Handler
	if perMinute := envInt("CLIENT_ERRORS_PER_MINUTE", 10); perMinute > 0 {
		clientErrorsHandler = clienterror.NewHandler(responder, errorLogRepo)
		clientErrorsMW = ratelimit.Middleware(ratelimit.New(perMinute, time.Minute), responder, proxyHops)
	}

	// /healthz: Railway's check and the external monitor's (specs/072).
	healthHandler := health.NewHandler(responder, health.NewChecker(pool, os.Getenv("RAILWAY_GIT_COMMIT_SHA")))

	// The root router puts /healthz before the API's own (no console log, CORS or limit) and mounts the API at "/".
	r := server.NewHandler(server.Deps{
		Health:            healthHandler,
		PhotoStorageTest:  photoControl,
		ClientErrors:      clientErrorsHandler,
		ClientErrorsLimit: clientErrorsMW,
		RateLimit:         generalMW,
		StrictRateLimit:   strictMW,
		UploadLimit:       uploadMW,
		DownloadLimit:     downloadMW,
		ExportLimit:       exportMW,
		Responder:         responder,
		Catalog:           catalogHandler,
		Account:           accountHandler,
		Legal:             legal.NewHandler(legal.NewRepository(pool, legalCatalog), responder),
		Consultation:      consultationHandler,
		Reminder:          reminderHandler,
		Family:            familyHandler,
		Supplement:        supplementHandler,
		ChildDevice:       childDeviceHandler,
		DoctorLink:        doctorLinkHandler,
		Appointment:       appointmentHandler,
		Vaccination:       vaccinationHandler,
		Cabinet:           cabinet.NewHandler(cabinet.NewService(cabinet.NewRepository(pool).WithPhotos(photoService)), responder),
		Doctors:           doctors.NewHandler(doctors.NewService(doctors.NewRepository(pool)), responder),
		Growth:            growthHandler,
		IllnessLog:        illnessLogHandler,
		Documents:         documentsHandler,
		ChildProfile:      childProfileHandler,
		ChildRecord:       childRecordHandler,
		ChildMerge:        childMergeHandler,
		HistoryExport:     historyExportHandler,
		AccountDeletion:   accountdeletion.NewHandler(deletionService, responder),
		DeletionRepo:      deletionRepo,
		DataExport:        dataexport.NewHandler(responder, pool, dataexport.NewFamilyOwnerResolver(pool)).WithPhotos(photoService),
		Payments:          paymentsHandler,
		Ops:               opsHandler,
		OpsKey:            opsKey,
		Ownership:         ownership.NewRepository(pool),
		Access:            access.NewRepository(pool),
		FrontendOrigin:    frontendOrigin,
		RequireSession:    authmw.RequireSession(responder, authmw.PartyOptions(os.Getenv("CLERK_AUTHORIZED_PARTIES"))...),
	})

	// Swagger UI, generated from the @swag annotations on the handlers below
	// (run `swag init` from backend/ after changing any of them — see
	// backend/CLAUDE.md).
	// Only on a developer's machine, or when SWAGGER_ENABLED=true: a deployed API does not describe itself (specs/037).
	if warning := server.AuthorizedPartiesWarning(os.Getenv("FRONTEND_ORIGIN"), os.Getenv("CLERK_AUTHORIZED_PARTIES")); warning != "" {
		log.Print(warning)
	}
	if server.SwaggerEnabled(os.Getenv("SWAGGER_ENABLED"), os.Getenv("FRONTEND_ORIGIN")) {
		r.Get("/swagger/*", httpSwagger.WrapHandler)
	}

	port := os.Getenv("PORT")
	if port == "" {
		port = "8080"
	}

	// The timeouts keep a slow or idle connection from holding the server (the largest body is the 11 MiB consultation with
	// its photo: two minutes are enough even on a poor mobile connection).
	srv := &http.Server{
		Addr:              ":" + port,
		Handler:           r,
		ReadHeaderTimeout: 10 * time.Second,
		ReadTimeout:       2 * time.Minute,
		WriteTimeout:      2 * time.Minute,
		IdleTimeout:       2 * time.Minute,
	}
	go func() {
		<-ctx.Done()
		shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		_ = srv.Shutdown(shutdownCtx)
	}()

	log.Printf("PediTrack API listening on :%s", port)
	if err := srv.ListenAndServe(); err != nil && err != http.ErrServerClosed {
		log.Fatalf("server error: %v", err)
	}
	// The e-mails still queued are closed as failed (so no invitation waits "sending" forever); a few seconds are enough for it.
	if mailStopped != nil {
		select {
		case <-mailStopped:
		case <-time.After(5 * time.Second):
		}
	}
}

// envInt reads an integer environment variable; unset or invalid gives def.
func envInt(name string, def int) int {
	if v, err := strconv.Atoi(strings.TrimSpace(os.Getenv(name))); err == nil && v >= 0 {
		return v
	}
	return def
}
