// Package server builds the HTTP router: which routes are public, which need
// a verified Clerk session, and which also need the session to own — or, since
// specs/032-compartir-con-familia, to have a level of access over — what is
// being asked for (specs/008-autenticacion-cuenta). It lives here, and not in
// cmd/api, so that this security-critical wiring is covered by tests.
package server

import (
	"net/http"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
	"github.com/go-chi/cors"

	"github.com/Ulisesgtz/medic-track/backend/internal/access"
	"github.com/Ulisesgtz/medic-track/backend/internal/account"
	"github.com/Ulisesgtz/medic-track/backend/internal/accountdeletion"
	"github.com/Ulisesgtz/medic-track/backend/internal/appointment"
	"github.com/Ulisesgtz/medic-track/backend/internal/authmw"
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
	"github.com/Ulisesgtz/medic-track/backend/internal/family"
	"github.com/Ulisesgtz/medic-track/backend/internal/growth"
	"github.com/Ulisesgtz/medic-track/backend/internal/health"
	"github.com/Ulisesgtz/medic-track/backend/internal/historyexport"
	"github.com/Ulisesgtz/medic-track/backend/internal/httpx"
	"github.com/Ulisesgtz/medic-track/backend/internal/illnesslog"
	"github.com/Ulisesgtz/medic-track/backend/internal/legal"
	"github.com/Ulisesgtz/medic-track/backend/internal/ops"
	"github.com/Ulisesgtz/medic-track/backend/internal/ownership"
	"github.com/Ulisesgtz/medic-track/backend/internal/payments"
	"github.com/Ulisesgtz/medic-track/backend/internal/photos"
	"github.com/Ulisesgtz/medic-track/backend/internal/reminder"
	"github.com/Ulisesgtz/medic-track/backend/internal/supplement"
	"github.com/Ulisesgtz/medic-track/backend/internal/vaccination"
)

// Deps is everything the router is built from.
type Deps struct {
	Responder    *httpx.Responder
	Catalog      *catalog.Handler
	Account      *account.Handler
	Consultation *consultation.Handler
	Reminder     *reminder.Handler
	Family       *family.Handler
	// Supplement: the parents' supplement routines (specs/033).
	Supplement *supplement.Handler
	// Appointment: the next appointment of a consultation (specs/033, part 2).
	Appointment *appointment.Handler
	// ChildDevice: the access of a child's own phone (specs/047): the parents' routes to make it and the public one that opens it.
	ChildDevice *childdevice.Handler
	// DoctorLink: the read-only link a family gives a doctor (specs/105): the Tutors' route to make it and the public one that opens it.
	DoctorLink *doctorlink.Handler
	// Vaccination: the child's vaccination card, the doses a parent records by hand (specs/046).
	Vaccination *vaccination.Handler
	// Cabinet: the family's medicine cabinet (specs/062).
	Cabinet *cabinet.Handler
	// Doctors: the family's directory of doctors (specs/099).
	Doctors *doctors.Handler
	// Growth: a child's measurements and the growth chart (specs/063).
	Growth *growth.Handler
	// Documents: the studies and papers of a child and of the person (specs/103). Nil = the routes are not registered.
	Documents *documents.Handler
	// IllnessLog: the log of temperature and symptoms during an illness (specs/082). Nil = the routes are not registered.
	IllnessLog *illnesslog.Handler
	// ChildProfile corrects a child's own data (specs/064).
	ChildProfile *childprofile.Handler
	// ChildRecord is a child's record sheet: allergies, blood type, conditions, pediatrician (specs/073).
	ChildRecord *childrecord.Handler
	// ChildMerge: joining the person's own child with the family's and the pairing screen (specs/074). Nil = the routes are not registered.
	ChildMerge *childmerge.Handler
	// AccountDeletion and DeletionRepo: asking for, reading and canceling an account's deletion, and the guard that pauses an
	// account scheduled for deletion on every other route (specs/070). Nil = none of it is registered.
	AccountDeletion *accountdeletion.Handler
	DeletionRepo    *accountdeletion.Repository
	// DataExport: «Descargar todos mis datos» (specs/070), any plan.
	DataExport *dataexport.Handler
	// HistoryExport: the data of the history's PDF (specs/050). Nil = the route is not registered.
	HistoryExport *historyexport.Handler
	// Payments: the subscription of the full plan (specs/045). Nil = the charge is not available in this environment: none of its routes
	// (including the provider's public notice) is registered.
	Payments *payments.Handler
	// PhotoStorageTest: the helper that puts the in-memory photo bucket down and up (PHOTOS_DRIVER=memory: E2E and development
	// only, specs/084). Nil = the route is not registered.
	PhotoStorageTest *photos.MemoryControl
	// Health: GET/HEAD /healthz for Railway and the external monitor (specs/072). It is registered in the root router
	// (NewHandler), outside the request limit, the console log and CORS. Nil = not registered.
	Health *health.Handler
	// ClientErrors: POST /client-errors, the app's own error reports (specs/072). Public, with a per-address limit of its
	// own (ClientErrorsLimit, nil = none). Nil handler = the route is not registered (CLIENT_ERRORS_PER_MINUTE=0).
	ClientErrors      *clienterror.Handler
	ClientErrorsLimit func(http.Handler) http.Handler
	// Legal: the versions of the Terms and the privacy notice, public to read (specs/111). Nil = not registered.
	Legal *legal.Handler
	// Ops and OpsKey: the read-only queries over error_logs for the team that runs the service (specs/021). Without
	// both the routes are not registered at all: there is no open door by default.
	Ops    *ops.Handler
	OpsKey string
	// Ownership answers "is this account the session's own?" (the person's own notice, reminder settings and devices).
	Ownership *ownership.Repository
	// Access answers "what can the session do with this child, consultation or family?" (specs/032-compartir-con-familia).
	Access         *access.Repository
	FrontendOrigin string
	// RateLimit limits every route per client address; StrictRateLimit adds a tighter limit to the ones anyone can reach
	// or that guess a secret (the "Tomada" button, the invitation preview, accept and decline). Nil = no limit (tests).
	RateLimit       func(http.Handler) http.Handler
	StrictRateLimit func(http.Handler) http.Handler
	// UploadLimit, DownloadLimit and ExportLimit are the limits per signed-in person (specs/114) of the routes that receive a
	// photo or a file, of those that deliver one, and of the two downloads of all one's data. Nil = no limit (tests).
	UploadLimit   func(http.Handler) http.Handler
	DownloadLimit func(http.Handler) http.Handler
	ExportLimit   func(http.Handler) http.Handler
	// RequireSession verifies the Clerk session (authmw.RequireSession in
	// production; tests inject one that verifies against a local key).
	RequireSession func(http.Handler) http.Handler
}

// NewHandler is the root router of the server: what is registered here (today /healthz) goes BEFORE everything else and
// skips the API's console log, CORS and request limit — a monitor asking every minute must not fill the log, be limited
// or need an origin. It returns the *chi.Mux so cmd/api can add Swagger to it. Everything else is NewRouter's, mounted at "/" (specs/072, research R1).
func NewHandler(d Deps) *chi.Mux {
	root := chi.NewRouter()
	if d.Health != nil {
		root.Get("/healthz", d.Health.Health)
		root.Head("/healthz", d.Health.Health)
	}
	root.Mount("/", NewRouter(d))
	return root
}

// orPass is the limit, or a middleware that does nothing when there is none.
func orPass(limit func(http.Handler) http.Handler) func(http.Handler) http.Handler {
	if limit != nil {
		return limit
	}
	return func(next http.Handler) http.Handler { return next }
}

// NewRouter registers every route. Only the catalog is public; everything
// else needs a session, and every route that names an account, child or
// consultation also needs the session to own it.
func NewRouter(d Deps) *chi.Mux {
	r := chi.NewRouter()
	r.Use(middleware.Logger)
	r.Use(middleware.Recoverer)
	if d.PhotoStorageTest != nil {
		r.Use(d.PhotoStorageTest.Middleware) // PHOTOS_DRIVER=memory only: a request can find the photo bucket down (specs/084)
	}
	r.Use(cors.Handler(cors.Options{
		AllowedOrigins:   []string{d.FrontendOrigin},
		AllowedMethods:   []string{"GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"},
		AllowedHeaders:   []string{"Content-Type", "Authorization"},
		ExposedHeaders:   []string{"Content-Disposition"},
		AllowCredentials: false,
		MaxAge:           300,
	}))

	if d.RateLimit != nil {
		r.Use(d.RateLimit)
	}
	strict := orPass(d.StrictRateLimit)
	// specs/114: each route that receives or delivers a file takes one of these AFTER its access guard
	// (abuse_router_test.go lists every route: a new one has to say which it takes).
	uploads, downloads, exports := orPass(d.UploadLimit), orPass(d.DownloadLimit), orPass(d.ExportLimit)

	r.Get("/catalog/countries", d.Catalog.ListCountries)
	r.Get("/catalog/countries/{countryCode}/states", d.Catalog.ListStates)
	r.Get("/catalog/symptoms", d.Catalog.ListSymptoms)
	r.Get("/catalog/vaccines", d.Catalog.ListVaccines)
	r.Get("/catalog/activity-types", d.Catalog.ListActivityTypes)

	// The texts to read and to accept (specs/111): public, whoever is creating an account has no session yet.
	if d.Legal != nil {
		r.Get("/legal/current", d.Legal.Current)
		r.Get("/legal/documents/{document}", d.Legal.Document)
	}

	// The app reports its own errors here (specs/072): public, under the general limit and a limit of its own that nothing
	// else shares (a flood of reports must never use up "Tomada" or the invitations). Every rejection is unlogged.
	if d.ClientErrors != nil {
		r.With(orPass(d.ClientErrorsLimit)).Post("/client-errors", d.ClientErrors.Submit)
	}

	// Operation queries: not for parents, so no Clerk session — a single key held by the server (ops.RequireKey), and
	// only if the server has one. A wrong key gets the same 404 as any unknown route.
	if d.Ops != nil && d.OpsKey != "" {
		requireKey := ops.RequireKey(d.OpsKey)
		r.With(requireKey).Get("/ops/error-logs", d.Ops.ListErrorLogs)
		r.With(requireKey).Get("/ops/error-logs/summary", d.Ops.ErrorLogSummary)
	}

	// The "Tomada" button of a reminder, sent by the service worker, which has no session: the
	// signed action token is the only thing it accepts, and it names a single dose (specs/011).
	r.With(strict).Post("/reminders/actions/taken", d.Reminder.MarkTaken)
	r.With(strict).Post("/reminders/actions/status", d.Reminder.ActionStatus)

	// A child's phone opens its link here: public (it has no session yet), strictly limited, and the same 404 for every failure (specs/047).
	if d.ChildDevice != nil {
		r.With(strict).Post("/child-device/redeem", d.ChildDevice.Redeem)
	}

	// A doctor opens a read-only link here (specs/105): public (the doctor has no account), strictly limited like the phone's link, and
	// the same 404 for every failure. It sits outside Clerk on purpose: the token in the body is the only thing it accepts.
	if d.DoctorLink != nil {
		r.With(strict).Post("/doctor-links/view", d.DoctorLink.View)
	}

	// The routes of a child's own phone (specs/047): a SHORT CLOSED LIST that reuses the parents' handlers behind the phone's own
	// credential (`Authorization: Device …`, never `Bearer`) and a guard that the resource is its child's. Everything else of the API
	// answers 401 to that credential, because it is not a session. A new route here needs its row in the lists of router_test.go.
	if d.ChildDevice != nil {
		r.Group(func(r chi.Router) {
			r.Use(d.ChildDevice.Auth())
			sameChild := d.ChildDevice.SameChild()
			routineOfChild := d.ChildDevice.RoutineOfChild()
			consultationOfChild := d.ChildDevice.ConsultationOfChild()
			r.Get("/child-device/me", d.ChildDevice.Me)
			r.Post("/child-device/rotate", d.ChildDevice.Rotate)
			r.With(sameChild).Get("/child-device/children/{childId}/overview", d.Consultation.GetChildOverview)
			r.With(sameChild).Get("/child-device/children/{childId}/routines", d.Supplement.ListRoutines)
			r.With(consultationOfChild).Patch("/child-device/consultations/{consultationId}/doses/{doseId}", d.Consultation.UpdateDose)
			r.With(routineOfChild).Patch("/child-device/routines/{routineId}/doses/{doseId}", d.Supplement.UpdateDose)
			r.With(routineOfChild).Post("/child-device/routines/{routineId}/done", d.Supplement.MarkRoutineDone)
			// The phone's own reminders: the push key, and turning them on and off for this browser.
			r.Get("/child-device/reminders/config", d.Reminder.GetConfig)
			r.Post("/child-device/reminder-devices", d.Reminder.RegisterChildDevice)
			r.Post("/child-device/reminder-devices/remove", d.Reminder.RemoveChildDevice)
		})
	}

	// The payment provider's notice (specs/045): public like the "Tomada" button, verified by the provider's signature and limited
	// strictly; only registered when the charge is configured. The fake provider's helpers exist only with PAYMENTS_DRIVER=fake.
	if d.Payments != nil {
		r.With(strict).Post("/payments/webhooks/mercadopago", d.Payments.Webhook)
		if d.Payments.Fake() {
			r.With(strict).Post("/payments/fake/{subscriptionId}/{action}", d.Payments.FakeAction)
		}
	}

	// The in-memory photo bucket's helper (specs/084): only with PHOTOS_DRIVER=memory.
	if d.PhotoStorageTest != nil {
		r.With(strict).Post("/photos/fake-storage/{state}", d.PhotoStorageTest.Set)
	}

	// The person's own account: their notice, reminder settings and devices stay theirs, never a family's.
	ownsAccount := authmw.RequireOwner(d.Responder, "accountId", d.Ownership.OwnsAccount)
	// Children, consultations and doses are reached through a level of access: Mark = see everything and mark doses (a
	// Caregiver, a Child-role member for their own child, or anyone invited once the owner's plan is no longer paid), Full =
	// everything (the owner and a Tutor). The server asks on every request, so quitting someone or a plan change is at once.
	seesChild := authmw.RequireAccess(d.Responder, "childId", access.Mark, d.Access.OnChild)
	fullChild := authmw.RequireAccess(d.Responder, "childId", access.Full, d.Access.OnChild)
	// The doctor's links (specs/105 FR-024): the owner and any active Tutor see and cut them whatever the plan; making one is fullChild.
	tutorChild := authmw.RequireAccess(d.Responder, "childId", access.Full, d.Access.OnChildAsTutor)
	seesConsultation := authmw.RequireAccess(d.Responder, "consultationId", access.Mark, d.Access.OnConsultation)
	fullConsultation := authmw.RequireAccess(d.Responder, "consultationId", access.Full, d.Access.OnConsultation)
	// A supplement routine is reached through its child (specs/033): Mark = see and mark its doses, Full = create, edit, pause, finish.
	seesRoutine := authmw.RequireAccess(d.Responder, "routineId", access.Mark, d.Access.OnRoutine)
	fullRoutine := authmw.RequireAccess(d.Responder, "routineId", access.Full, d.Access.OnRoutine)
	// A consultation's appointment is reached through its child (specs/033, part 2): Mark = see it and choose one's own reminders, Full = create, edit, mark.
	seesAppointment := authmw.RequireAccess(d.Responder, "appointmentId", access.Mark, d.Access.OnAppointment)
	fullAppointment := authmw.RequireAccess(d.Responder, "appointmentId", access.Full, d.Access.OnAppointment)
	// Adding a child to a family (its owner account): the owner or one of its Tutors.
	fullAccount := authmw.RequireAccess(d.Responder, "accountId", access.Full, d.Access.OnAccount)
	// The family's medicine cabinet (specs/062), by its owner account: Mark = see it (a Caregiver, a Tutor of a lapsed family).
	seesAccount := authmw.RequireAccess(d.Responder, "accountId", access.Mark, d.Access.OnAccount)
	// A doctor of the family's directory (specs/099), reached through the family's owner account it belongs to.
	seesDoctor := authmw.RequireAccess(d.Responder, "doctorId", access.Mark, d.Access.OnDoctor)
	fullDoctor := authmw.RequireAccess(d.Responder, "doctorId", access.Full, d.Access.OnDoctor)
	// A person's own consultations (specs/058): Full = the person themself; Mark = a Tutor of their family while they share
	// them (see, mark and search); nobody else, whatever their role.
	seesPerson := authmw.RequireAccess(d.Responder, "accountId", access.Mark, d.Access.OnPerson)
	fullPerson := authmw.RequireAccess(d.Responder, "accountId", access.Full, d.Access.OnPerson)

	r.Group(func(r chi.Router) {
		r.Use(d.RequireSession)
		// An account scheduled for deletion can only read itself, its deletion and download its data (specs/070, research R3).
		if d.DeletionRepo != nil {
			r.Use(accountdeletion.RequireNotPending(d.Responder, d.DeletionRepo))
		}
		// An account that has not accepted the documents in force can only accept, leave or take its things (specs/111,
		// research R4). It comes with d.Legal on purpose: whoever publishes the texts also demands them.
		if d.Legal != nil {
			r.Use(legal.RequireAccepted(d.Responder, d.Legal.Repository()))
			r.With(ownsAccount).Post("/accounts/{accountId}/legal-acceptance", d.Legal.Accept)
			r.With(ownsAccount).Put("/accounts/{accountId}/legal-notice", d.Legal.CloseNotice)
		}

		r.Get("/accounts/me", d.Account.GetMe)
		// Specs/070: deleting the account (30 days to cancel) and downloading all its data — any plan.
		if d.AccountDeletion != nil {
			r.With(ownsAccount).Get("/accounts/{accountId}/deletion", d.AccountDeletion.GetDeletion)
			r.With(ownsAccount).Post("/accounts/{accountId}/deletion", d.AccountDeletion.RequestDeletion)
			r.With(ownsAccount).Post("/accounts/{accountId}/deletion/cancel", d.AccountDeletion.CancelDeletion)
		}
		if d.DataExport != nil {
			r.With(ownsAccount, strict, exports).Post("/accounts/{accountId}/data-export", d.DataExport.ExportOwn)
			r.With(strict, exports).Post("/family/children-export", d.DataExport.ExportFamilyChildren)
		}
		r.Post("/accounts", d.Account.CreateAccount)
		r.With(ownsAccount).Get("/accounts/{accountId}", d.Account.GetAccount)
		r.With(fullAccount).Post("/accounts/{accountId}/children", d.Account.AddChild)
		r.With(seesAccount).Get("/accounts/{accountId}/medicine-cabinet", d.Cabinet.ListItems)
		r.With(fullAccount, uploads).Post("/accounts/{accountId}/medicine-cabinet", d.Cabinet.CreateItem)
		r.With(seesAccount).Get("/accounts/{accountId}/medicine-cabinet/{itemId}", d.Cabinet.GetItem)
		r.With(fullAccount, uploads).Put("/accounts/{accountId}/medicine-cabinet/{itemId}", d.Cabinet.UpdateItem)
		r.With(fullAccount).Delete("/accounts/{accountId}/medicine-cabinet/{itemId}", d.Cabinet.DeleteItem)
		r.With(seesAccount, downloads).Get("/accounts/{accountId}/medicine-cabinet/{itemId}/photo", d.Cabinet.GetPhoto)
		// Specs/099: the family's directory of doctors. Any plan; the level is the family's (owner and Tutors write).
		r.With(seesAccount).Get("/accounts/{accountId}/doctors", d.Doctors.ListDoctors)
		r.With(fullAccount).Post("/accounts/{accountId}/doctors", d.Doctors.CreateDoctor)
		r.With(fullAccount).Get("/accounts/{accountId}/doctors/unlinked-names", d.Doctors.UnlinkedNames)
		r.With(seesDoctor).Get("/doctors/{doctorId}", d.Doctors.GetDoctor)
		r.With(fullDoctor).Put("/doctors/{doctorId}", d.Doctors.UpdateDoctor)
		r.With(fullDoctor).Delete("/doctors/{doctorId}", d.Doctors.DeleteDoctor)
		r.With(ownsAccount).Post("/accounts/{accountId}/disclaimer-acceptance", d.Account.AcceptDisclaimer)
		r.With(ownsAccount).Put("/accounts/{accountId}/first-use-guide", d.Account.SetFirstUseGuide)
		// Hiding the person's own children while they are in somebody's family (specs/074): the person's own account, any plan.
		r.With(ownsAccount).Put("/accounts/{accountId}/hidden-children", d.Account.SetHiddenChildren)
		r.With(ownsAccount).Patch("/accounts/{accountId}/reminder-settings", d.Account.UpdateReminderSettings)
		r.With(ownsAccount).Post("/accounts/{accountId}/reminder-devices", d.Reminder.RegisterDevice)
		r.With(ownsAccount).Post("/accounts/{accountId}/reminder-devices/remove", d.Reminder.RemoveDevice)
		// The subscription of the full plan (specs/045): each person subscribes for their own account; whether an invited person
		// may is decided by the service (payments.CanSubscribe), not by the guard.
		if d.Payments != nil {
			r.With(ownsAccount).Get("/accounts/{accountId}/subscription", d.Payments.GetSubscription)
			r.With(ownsAccount).Post("/accounts/{accountId}/subscription", d.Payments.Subscribe)
			r.With(ownsAccount).Post("/accounts/{accountId}/subscription/cancel", d.Payments.Cancel)
		}

		// Sharing with the family (specs/032): no id in the route names a resource; the family's rules (who can invite, whose
		// e-mail can accept) are enforced by the service from the session itself.
		r.Get("/family", d.Family.GetFamily)
		r.Post("/family/invitations", d.Family.CreateInvitation)
		r.With(strict).Post("/family/invitations/preview", d.Family.PreviewInvitation)
		r.With(strict).Post("/family/invitations/accept", d.Family.AcceptInvitation)
		r.With(strict).Post("/family/invitations/decline", d.Family.DeclineInvitation)
		r.Post("/family/invitations/{invitationId}/resend", d.Family.ResendInvitation)
		r.Post("/family/invitations/{invitationId}/cancel", d.Family.CancelInvitation)
		r.Post("/family/members/{memberId}/remove", d.Family.RemoveMember)
		r.Post("/family/leave", d.Family.LeaveFamily)
		// Joining the person's own child with the family's (specs/074): the family is the session's own, no id names it; the ids of the
		// children travel in the body and the handler checks them under the lock of the union. Never under /child-device.
		if d.ChildMerge != nil {
			r.Get("/family/merge-options", d.ChildMerge.GetOptions)
			r.Post("/family/merges/preview", d.ChildMerge.Preview)
			r.Post("/family/merges", d.ChildMerge.Merge)
		}

		r.Get("/reminders/config", d.Reminder.GetConfig)

		// A child's phone (specs/047): the parent makes its one-use link; the phone's own routes are in the /child-device group.
		if d.ChildDevice != nil {
			r.With(fullChild).Post("/children/{childId}/device-links", d.ChildDevice.CreateLink)
			r.With(seesChild).Get("/children/{childId}/device-links", d.ChildDevice.List)
			r.With(fullChild).Post("/children/{childId}/device-links/{linkId}/revoke", d.ChildDevice.Revoke)
			r.With(fullChild).Patch("/children/{childId}/device-links/{linkId}", d.ChildDevice.Update)
		}

		// The doctor's link (specs/105): only a Tutor (or the owner) makes one; the doctor's own route is the public one above.
		if d.DoctorLink != nil {
			r.With(fullChild).Post("/children/{childId}/doctor-links", d.DoctorLink.Create)
			r.With(tutorChild).Get("/children/{childId}/doctor-links", d.DoctorLink.List)
			r.With(tutorChild).Post("/children/{childId}/doctor-links/{linkId}/revoke", d.DoctorLink.Revoke)
		}

		r.With(seesChild).Get("/children/{childId}/consultations", d.Consultation.ListConsultations)
		r.With(seesChild).Get("/children/{childId}/overview", d.Consultation.GetChildOverview)
		// Specs/095: the «en caso de» block of a child (never under /child-device).
		r.With(seesChild).Get("/children/{childId}/as-needed", d.Consultation.ListAsNeededForChild)
		// Specs/031: the paid plan's history. Search is a POST so the typed text stays out of the address (and the logs).
		r.With(seesChild).Post("/children/{childId}/consultations/search", d.Consultation.SearchConsultations)
		r.With(seesChild).Get("/children/{childId}/history-options", d.Consultation.HistoryOptions)
		r.With(fullChild, uploads).Post("/children/{childId}/consultations", d.Consultation.CreateConsultation)
		r.With(seesConsultation, downloads).Get("/consultations/{consultationId}", d.Consultation.GetConsultation)
		// The prescription photo alone, for the history's PDF (specs/050), which asks for each photo apart.
		r.With(seesConsultation, downloads).Get("/consultations/{consultationId}/photo", d.Consultation.GetPhoto)
		r.With(seesConsultation).Patch("/consultations/{consultationId}/doses/{doseId}", d.Consultation.UpdateDose)
		// Specs/051: editing a saved consultation (any plan; the free plan's one-active-treatment rule still applies).
		r.With(fullConsultation, uploads).Put("/consultations/{consultationId}", d.Consultation.UpdateConsultation)
		r.With(fullConsultation).Post("/consultations/{consultationId}/medications/{medicationId}/end", d.Consultation.EndTreatment)
		r.With(fullConsultation).Post("/consultations/{consultationId}/medications/{medicationId}/extend", d.Consultation.ExtendTreatment)
		// Specs/095: registering that an «en caso de» medication was given needs only to see the consultation (a Caregiver
		// registers too, on any plan); who may correct or delete a registered dose is decided by the repository.
		r.With(seesConsultation).Post("/consultations/{consultationId}/medications/{medicationId}/given", d.Consultation.RecordGiven)
		r.With(seesConsultation).Patch("/consultations/{consultationId}/medications/{medicationId}/given/{givenId}", d.Consultation.UpdateGiven)
		r.With(seesConsultation).Delete("/consultations/{consultationId}/medications/{medicationId}/given/{givenId}", d.Consultation.DeleteGiven)

		// A person's own consultations and appointments (specs/058); each one is then reached through its ordinary route.
		r.With(seesPerson).Get("/accounts/{accountId}/consultations", d.Consultation.ListOwnConsultations)
		r.With(fullPerson, uploads).Post("/accounts/{accountId}/consultations", d.Consultation.CreateOwnConsultation)
		r.With(seesPerson).Get("/accounts/{accountId}/overview", d.Consultation.GetOwnOverview)
		r.With(seesPerson).Get("/accounts/{accountId}/as-needed", d.Consultation.ListAsNeededForPerson)
		r.With(seesPerson).Get("/accounts/{accountId}/appointments", d.Appointment.ForPerson)
		// Their history (specs/031) and its PDF (specs/050): a Tutor it is shared with searches; only the person exports.
		r.With(seesPerson).Post("/accounts/{accountId}/consultations/search", d.Consultation.SearchOwnConsultations)
		r.With(seesPerson).Get("/accounts/{accountId}/history-options", d.Consultation.OwnHistoryOptions)
		if d.HistoryExport != nil {
			r.With(fullPerson).Post("/accounts/{accountId}/export", d.HistoryExport.ExportOwn)
		}
		r.With(fullPerson).Post("/accounts/{accountId}/appointments", d.Appointment.CreateOwn)
		// The switch is the person's own decision; «Tus avisos» of a shared consultation, each Tutor's.
		r.With(ownsAccount).Put("/accounts/{accountId}/consultation-sharing", d.Consultation.SetSharing)
		r.With(seesConsultation).Put("/consultations/{consultationId}/my-reminders", d.Consultation.SetOwnReminders)

		// Supplement routines (specs/033).
		r.With(seesChild).Get("/children/{childId}/routines", d.Supplement.ListRoutines)
		r.With(fullChild).Post("/children/{childId}/routines", d.Supplement.CreateRoutine)
		r.With(seesRoutine).Get("/routines/{routineId}", d.Supplement.GetRoutine)
		r.With(seesRoutine).Patch("/routines/{routineId}/doses/{doseId}", d.Supplement.UpdateDose)
		r.With(seesRoutine).Put("/routines/{routineId}/my-reminders", d.Supplement.SetMyReminders)
		r.With(seesRoutine).Post("/routines/{routineId}/done", d.Supplement.MarkRoutineDone)
		r.With(fullRoutine).Patch("/routines/{routineId}", d.Supplement.UpdateRoutine)
		// Specs/075: only the type of an activity, any state, no plan.
		r.With(fullRoutine).Put("/routines/{routineId}/activity-type", d.Supplement.SetActivityType)
		r.With(fullRoutine).Post("/routines/{routineId}/pause", d.Supplement.PauseRoutine)
		r.With(fullRoutine).Post("/routines/{routineId}/resume", d.Supplement.ResumeRoutine)
		r.With(fullRoutine).Post("/routines/{routineId}/finish", d.Supplement.FinishRoutine)
		// Specs/060: delete one captured by mistake — only with no marked dose (otherwise it is finished), any plan.
		r.With(fullRoutine).Delete("/routines/{routineId}", d.Supplement.DeleteRoutine)

		// The person's own routines (specs/033, part 3): only their own account, never through a child.
		r.With(ownsAccount).Get("/accounts/{accountId}/routines", d.Supplement.ListPersonalRoutines)
		r.With(ownsAccount).Post("/accounts/{accountId}/routines", d.Supplement.CreatePersonalRoutine)
		r.With(ownsAccount).Post("/accounts/{accountId}/routines/notice-seen", d.Supplement.AcknowledgePersonalNotice)

		// Next appointment (specs/033, part 2).
		r.With(seesChild).Get("/children/{childId}/appointments", d.Appointment.ForChild)
		r.With(seesConsultation).Get("/consultations/{consultationId}/appointment", d.Appointment.ForConsultation)
		r.With(fullConsultation).Post("/consultations/{consultationId}/appointments", d.Appointment.Create)
		r.With(fullChild).Post("/children/{childId}/appointments", d.Appointment.CreateForChild)
		// Specs/046: the vaccination card. Reading is Mark (a Caregiver sees it); recording, correcting and deleting are Full. The ids of
		// a dose are checked against the child of the route, so a dose of another child is a 404 and needs no access function of its own.
		// The history's PDF (specs/050): everything the document shows, the choice in the body; read access, the paid plan decided inside.
		if d.HistoryExport != nil {
			r.With(seesChild).Post("/children/{childId}/export", d.HistoryExport.Export)
		}
		r.With(seesChild).Get("/children/{childId}/vaccinations", d.Vaccination.ListVaccinations)
		r.With(fullChild).Post("/children/{childId}/vaccinations", d.Vaccination.CreateVaccination)
		r.With(fullChild).Patch("/children/{childId}/vaccinations/{vaccinationId}", d.Vaccination.UpdateVaccination)
		r.With(fullChild).Delete("/children/{childId}/vaccinations/{vaccinationId}", d.Vaccination.DeleteVaccination)
		r.With(seesChild).Get("/children/{childId}/vaccine-card-photos", d.Vaccination.ListPhotos)
		r.With(fullChild, uploads).Post("/children/{childId}/vaccine-card-photos", d.Vaccination.AddPhoto)
		r.With(seesChild, downloads).Get("/children/{childId}/vaccine-card-photos/{photoId}", d.Vaccination.GetPhoto)
		r.With(fullChild).Delete("/children/{childId}/vaccine-card-photos/{photoId}", d.Vaccination.DeletePhoto)
		// Specs/063: the growth record. Reading (and the chart, which asks the paid plan itself) is Mark; writing down, correcting,
		// removing and choosing the WHO table are Full, on any plan. Never under /child-device.
		r.With(seesChild).Get("/children/{childId}/growth-measurements", d.Growth.ListMeasurements)
		r.With(fullChild).Post("/children/{childId}/growth-measurements", d.Growth.CreateMeasurement)
		r.With(fullChild).Put("/children/{childId}/growth-measurements/{measurementId}", d.Growth.UpdateMeasurement)
		r.With(fullChild).Delete("/children/{childId}/growth-measurements/{measurementId}", d.Growth.DeleteMeasurement)
		r.With(fullChild).Put("/children/{childId}/growth-reference", d.Growth.SetReference)
		r.With(seesChild).Get("/children/{childId}/growth-chart", d.Growth.GetChart)
		// Specs/082: the illness log of a child. Any plan; Mark reads and writes (a Caregiver writes down), and correcting or deleting an
		// entry somebody else wrote needs Full (the repository decides). Never under /child-device.
		if d.IllnessLog != nil {
			r.With(seesChild).Get("/children/{childId}/illness-log", d.IllnessLog.List)
			r.With(seesChild).Post("/children/{childId}/illness-log", d.IllnessLog.Create)
			r.With(seesChild).Get("/children/{childId}/illness-log/chart", d.IllnessLog.Chart)
			r.With(seesChild).Put("/children/{childId}/illness-log/{entryId}", d.IllnessLog.Update)
			r.With(seesChild).Delete("/children/{childId}/illness-log/{entryId}", d.IllnessLog.Delete)
			// The person's own log: the person reads and writes; a Tutor of their family only reads, and only while they share.
			r.With(seesPerson).Get("/accounts/{accountId}/illness-log", d.IllnessLog.List)
			r.With(seesPerson).Get("/accounts/{accountId}/illness-log/chart", d.IllnessLog.Chart)
			r.With(fullPerson).Post("/accounts/{accountId}/illness-log", d.IllnessLog.Create)
			r.With(fullPerson).Put("/accounts/{accountId}/illness-log/{entryId}", d.IllnessLog.Update)
			r.With(fullPerson).Delete("/accounts/{accountId}/illness-log/{entryId}", d.IllnessLog.Delete)
		}
		// Specs/103: the documents of a child. Reading and opening is Mark (a Caregiver sees and opens); uploading, saving, correcting and
		// deleting are Full, and the server asks the paid plan for what adds. Never under /child-device nor in AllowedWhilePending.
		if d.Documents != nil {
			r.With(seesChild).Get("/children/{childId}/documents", d.Documents.List)
			r.With(seesChild).Get("/children/{childId}/documents/{documentId}", d.Documents.Get)
			r.With(seesChild, downloads).Get("/children/{childId}/documents/{documentId}/files/{fileId}", d.Documents.File)
			r.With(fullChild).Post("/children/{childId}/documents", d.Documents.Create)
			r.With(fullChild).Put("/children/{childId}/documents/{documentId}", d.Documents.Update)
			r.With(fullChild).Delete("/children/{childId}/documents/{documentId}", d.Documents.Delete)
			r.With(fullChild, uploads).Post("/children/{childId}/document-uploads", d.Documents.Upload)
			r.With(fullChild).Delete("/children/{childId}/document-uploads/{uploadId}", d.Documents.DeleteUpload)
			// The person's own documents (spec 103, US4): private. The person reads and writes; a Tutor of their family only reads, and
			// only while they share their consultations (`access.OwnLevelSQL`); a Caregiver, a Child-role member and the phone never.
			r.With(seesPerson).Get("/accounts/{accountId}/documents", d.Documents.List)
			r.With(seesPerson).Get("/accounts/{accountId}/documents/{documentId}", d.Documents.Get)
			r.With(seesPerson, downloads).Get("/accounts/{accountId}/documents/{documentId}/files/{fileId}", d.Documents.File)
			r.With(fullPerson).Post("/accounts/{accountId}/documents", d.Documents.Create)
			r.With(fullPerson).Put("/accounts/{accountId}/documents/{documentId}", d.Documents.Update)
			r.With(fullPerson).Delete("/accounts/{accountId}/documents/{documentId}", d.Documents.Delete)
			r.With(fullPerson, uploads).Post("/accounts/{accountId}/document-uploads", d.Documents.Upload)
			r.With(fullPerson).Delete("/accounts/{accountId}/document-uploads/{uploadId}", d.Documents.DeleteUpload)
		}
		// Specs/064: correcting the child's own data (names, birth date, height, weight) is Full; the service asks the paid plan
		// for the identity. Never under /child-device.
		r.With(fullChild).Put("/children/{childId}", d.ChildProfile.UpdateChild)
		// Specs/073: the record sheet. Any plan; reading is Mark, writing Full; never under /child-device.
		r.With(seesChild).Get("/children/{childId}/record", d.ChildRecord.GetRecord)
		r.With(fullChild).Put("/children/{childId}/record", d.ChildRecord.PutRecord)
		r.With(seesAppointment).Get("/appointments/{appointmentId}", d.Appointment.Get)
		r.With(fullAppointment).Patch("/appointments/{appointmentId}", d.Appointment.Update)
		r.With(fullAppointment).Post("/appointments/{appointmentId}/status", d.Appointment.SetStatus)
		r.With(seesAppointment).Put("/appointments/{appointmentId}/my-reminders", d.Appointment.SetMyReminders)
	})

	return r
}
