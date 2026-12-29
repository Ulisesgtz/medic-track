import { lazy, Suspense } from 'react'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { useAuth } from '@clerk/react'
import { QueryClientProvider } from '@tanstack/react-query'
import { AccountSignupPage } from './features/account-signup/AccountSignupPage'
import { CompleteGoogleSignupPage } from './features/account-signup/CompleteGoogleSignupPage'
import { HomePage } from './features/home/HomePage'
import { ChildDetailPage } from './features/consultations/ChildDetailPage'
import { ConsultationDetailPage } from './features/consultations/ConsultationDetailPage'
import { HistoryPage } from './features/consultations/HistoryPage'
import { AppointmentFormPage } from './features/appointments/AppointmentFormPage'
import { AppointmentHistoryPage } from './features/appointments/AppointmentHistoryPage'
import { FakeCheckoutPage } from './features/plans/FakeCheckoutPage'
import { PaymentReturnPage } from './features/plans/PaymentReturnPage'
import { PlansPage } from './features/plans/PlansPage'
import { AccountPage } from './features/account/AccountPage'
import { DeleteAccountPage } from './features/account/DeleteAccountPage'
import { PausedAccountGate } from './features/account/PausedAccountGate'
import { AcceptanceGate } from './features/legal/AcceptanceGate'
import { ProfilePage } from './features/profile/ProfilePage'
import { ProfileRedirect } from './features/profile/ProfileRedirect'
import { SharedProfilePage } from './features/profile/SharedProfilePage'
import { RoutineDetailPage } from './features/supplements/RoutineDetailPage'
import { RoutineFormPage } from './features/supplements/RoutineFormPage'
import { FamilyPage } from './features/family/FamilyPage'
import { InvitationPage } from './features/family/InvitationPage'
import { HowToContinuePage } from './features/family/merge/HowToContinuePage'
import { MergeFlow } from './features/family/merge/MergeFlow'
import { NewConsultationPage } from './features/consultations/NewConsultationPage'
import { EditConsultationPage } from './features/consultations/EditConsultationPage'
import { ForgotPasswordPage } from './features/auth/ForgotPasswordPage'
import { LoginPage } from './features/auth/LoginPage'
import { RequireSession } from './features/auth/RequireSession'
import { ChildDetailLoading } from './features/childDetail/ChildDetailLoading'
import { DoseNoticePage } from './features/doseNotice/DoseNoticePage'
import { DoctorLinksPage } from './features/doctorLink/manage/DoctorLinksPage'
import { DoctorViewPage } from './features/doctorLink/viewer/DoctorViewPage'
import { useClearCacheOnUserChange } from './features/auth/useClearCacheOnUserChange'
import { SsoCallbackPage } from './features/auth/SsoCallbackPage'
import { MessagePage } from './shared/ui/MessagePage'
import { ChildTodayPage } from './features/childDevice/phone/ChildTodayPage'
import { RedeemPage } from './features/childDevice/phone/RedeemPage'
import { readCredential } from './features/childDevice/phone/storage'
import { VaccinationCardPage } from './features/vaccinations/VaccinationCardPage'
import { CabinetPage } from './features/medicineCabinet/CabinetPage'
import { CabinetFormPage } from './features/medicineCabinet/CabinetFormPage'
import { CabinetItemPage } from './features/medicineCabinet/CabinetItemPage'
import { DoctorsPage } from './features/doctors/DoctorsPage'
import { DoctorFormPage } from './features/doctors/DoctorFormPage'
import { DoctorPage } from './features/doctors/DoctorPage'
import { ImportNamesPage } from './features/doctors/ImportNamesPage'
import { GrowthPage } from './features/growth/GrowthPage'
import { GrowthFormPage } from './features/growth/GrowthFormPage'
import { IllnessLogPage } from './features/illnessLog/IllnessLogPage'
import { IllnessLogNewPage } from './features/illnessLog/IllnessLogNewPage'
import { IllnessLogEditPage } from './features/illnessLog/IllnessLogEditPage'
import { DocumentsPage } from './features/documents/DocumentsPage'
import { DocumentEditorPage } from './features/documents/DocumentEditorPage'
import { DocumentDetailPage } from './features/documents/DocumentDetailPage'
import { EditChildPage } from './features/childProfile/EditChildPage'
import { EditChildRecordPage } from './features/childRecord/EditChildRecordPage'
import { createQueryClient } from './shared/offline/offlineGuard'
import { installConnectivity } from './shared/offline/connectivity'
import { bootOffline, useOfflineSession } from './shared/offline/offlineSession'
import { OfflinePersistence } from './shared/offline/OfflinePersistence'
import { RequireConnection } from './shared/offline/RequireConnection'
import { RenderErrorBoundary } from './shared/errorScreen/RenderErrorBoundary'
import { ErrorTestPage } from './shared/errorScreen/ErrorTestPage'
import { AppShell } from './features/home/AppShell'

// specs/111: loaded on demand, so the Markdown reader does not weigh on the start.
const LegalDocumentPage = lazy(() => import('./features/legal/LegalDocumentPage').then((m) => ({ default: m.LegalDocumentPage })))

// specs/067: mutations never wait to be sent later, and the installed phone's copy is read back before the first screen.
const queryClient = createQueryClient()
installConnectivity()
void bootOffline(queryClient)

/**
 * `/home`, the installed app's start_url. A phone that carries a child's access (specs/047) and has no parent session is the child's:
 * it goes to its own screen instead of the parents' login. Everybody else gets the home behind the session guard, as before.
 */
function HomeRoute() {
  const { isLoaded, isSignedIn } = useAuth()
  const mode = useOfflineSession()
  // Without a network a child's phone (no parents' copy) still goes to its own screen, which opens offline too (specs/067).
  if (readCredential() && ((isLoaded && !isSignedIn) || mode === 'gate'))
    return <Navigate to="/hijo/hoy" replace />
  return (
    <RequireSession>
      <HomePage />
    </RequireSession>
  )
}

function SessionCacheGuard() {
  useClearCacheOnUserChange()
  return null
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <SessionCacheGuard />
      <OfflinePersistence />
      <BrowserRouter>
        {/* specs/072: a screen that breaks while the frame itself draws (also the paused-account guard) shows the error screen (B), not a blank page; the ones inside AppShell have their own, inner boundary (A). It needs the router (it reads the address). */}
        <RenderErrorBoundary frame="page">
          {/* Specs/070: an account scheduled for deletion only sees its paused screen, on any route. */}
          <PausedAccountGate>
            {/* Specs/111: an account that owes an acceptance is asked over its screen, which stays as it was. */}
            <AcceptanceGate>
              <Routes>
                <Route path="/signup" element={<AccountSignupPage />} />
                <Route
                  path="/registro/completar"
                  element={
                    <RequireSession>
                      <CompleteGoogleSignupPage />
                    </RequireSession>
                  }
                />
                {/* specs/111: the Terms and the privacy notice, public, at the same addresses as the site's. */}
                <Route
                  path="/terminos"
                  element={
                    <Suspense fallback={null}>
                      <LegalDocumentPage document="terms" />
                    </Suspense>
                  }
                />
                <Route
                  path="/aviso-de-privacidad"
                  element={
                    <Suspense fallback={null}>
                      <LegalDocumentPage document="privacy" />
                    </Suspense>
                  }
                />
                <Route path="/sso-callback" element={<SsoCallbackPage />} />
                <Route path="/login" element={<LoginPage />} />
                <Route path="/recuperar-contrasena" element={<ForgotPasswordPage />} />
                <Route path="/home" element={<HomeRoute />} />
                <Route
                  path="/children/:childId"
                  element={
                    <RequireSession loading={<ChildDetailLoading />}>
                      <ChildDetailPage />
                    </RequireSession>
                  }
                />
                {/* specs/062: the family's medicine cabinet. */}
                <Route
                  path="/botiquin"
                  element={
                    <RequireSession>
                      <CabinetPage />
                    </RequireSession>
                  }
                />
                <Route
                  path="/botiquin/nuevo"
                  element={
                    <RequireSession>
                      <CabinetFormPage key="new" />
                    </RequireSession>
                  }
                />
                <Route
                  path="/botiquin/:itemId"
                  element={
                    <RequireSession>
                      <CabinetItemPage />
                    </RequireSession>
                  }
                />
                <Route
                  path="/botiquin/:itemId/editar"
                  element={
                    <RequireSession>
                      <CabinetFormPage key="edit" />
                    </RequireSession>
                  }
                />
                {/* specs/099: the family directory of doctors. */}
                <Route
                  path="/doctores"
                  element={
                    <RequireSession>
                      <DoctorsPage />
                    </RequireSession>
                  }
                />
                <Route
                  path="/doctores/nuevo"
                  element={
                    <RequireSession>
                      <DoctorFormPage key="new" />
                    </RequireSession>
                  }
                />
                <Route
                  path="/doctores/desde-consultas"
                  element={
                    <RequireSession>
                      <ImportNamesPage />
                    </RequireSession>
                  }
                />
                <Route
                  path="/doctores/:doctorId/editar"
                  element={
                    <RequireSession>
                      <DoctorFormPage key="edit" />
                    </RequireSession>
                  }
                />
                <Route
                  path="/doctores/:doctorId"
                  element={
                    <RequireSession>
                      <DoctorPage />
                    </RequireSession>
                  }
                />
                <Route
                  path="/children/:childId/editar"
                  element={
                    <RequireSession>
                      <EditChildPage />
                    </RequireSession>
                  }
                />
                <Route
                  path="/children/:childId/ficha/editar"
                  element={
                    <RequireSession>
                      <EditChildRecordPage />
                    </RequireSession>
                  }
                />
                {/* specs/105: the Tutors make and cut the read-only links for the doctor. No RequireConnection: losing the connection must not
                    unmount the page (the form, or the link just made, which is shown once); the buttons that need the network turn themselves off. */}
                <Route
                  path="/children/:childId/liga-medico"
                  element={
                    <RequireSession>
                      <DoctorLinksPage />
                    </RequireSession>
                  }
                />
                <Route
                  path="/children/:childId/crecimiento"
                  element={
                    <RequireSession>
                      <RequireConnection>
                        <GrowthPage />
                      </RequireConnection>
                    </RequireSession>
                  }
                />
                <Route
                  path="/children/:childId/crecimiento/nueva"
                  element={
                    <RequireSession>
                      <RequireConnection>
                        <GrowthFormPage key="new" />
                      </RequireConnection>
                    </RequireSession>
                  }
                />
                <Route
                  path="/children/:childId/crecimiento/:measurementId/editar"
                  element={
                    <RequireSession>
                      <RequireConnection>
                        <GrowthFormPage key="edit" />
                      </RequireConnection>
                    </RequireSession>
                  }
                />
                <Route
                  path="/children/:childId/bitacora"
                  element={
                    <RequireSession>
                      <IllnessLogPage />
                    </RequireSession>
                  }
                />
                <Route
                  path="/children/:childId/bitacora/nueva"
                  element={
                    <RequireSession>
                      <IllnessLogNewPage />
                    </RequireSession>
                  }
                />
                <Route
                  path="/children/:childId/bitacora/:entryId/editar"
                  element={
                    <RequireSession>
                      <IllnessLogEditPage />
                    </RequireSession>
                  }
                />
                <Route
                  path="/children/:childId/documentos"
                  element={
                    <RequireSession>
                      <DocumentsPage />
                    </RequireSession>
                  }
                />
                <Route
                  path="/children/:childId/documentos/nuevo"
                  element={
                    <RequireSession>
                      <DocumentEditorPage />
                    </RequireSession>
                  }
                />
                <Route
                  path="/children/:childId/documentos/:documentId"
                  element={
                    <RequireSession>
                      <DocumentDetailPage />
                    </RequireSession>
                  }
                />
                <Route
                  path="/children/:childId/documentos/:documentId/editar"
                  element={
                    <RequireSession>
                      <DocumentEditorPage />
                    </RequireSession>
                  }
                />
                <Route
                  path="/yo/documentos"
                  element={
                    <RequireSession>
                      <DocumentsPage />
                    </RequireSession>
                  }
                />
                <Route
                  path="/yo/documentos/nuevo"
                  element={
                    <RequireSession>
                      <DocumentEditorPage />
                    </RequireSession>
                  }
                />
                <Route
                  path="/yo/documentos/:documentId"
                  element={
                    <RequireSession>
                      <DocumentDetailPage />
                    </RequireSession>
                  }
                />
                <Route
                  path="/yo/documentos/:documentId/editar"
                  element={
                    <RequireSession>
                      <DocumentEditorPage />
                    </RequireSession>
                  }
                />
                <Route
                  path="/personas/:accountId/documentos"
                  element={
                    <RequireSession>
                      <DocumentsPage />
                    </RequireSession>
                  }
                />
                <Route
                  path="/personas/:accountId/documentos/:documentId"
                  element={
                    <RequireSession>
                      <DocumentDetailPage />
                    </RequireSession>
                  }
                />
                <Route
                  path="/yo/bitacora"
                  element={
                    <RequireSession>
                      <IllnessLogPage />
                    </RequireSession>
                  }
                />
                <Route
                  path="/yo/bitacora/nueva"
                  element={
                    <RequireSession>
                      <IllnessLogNewPage />
                    </RequireSession>
                  }
                />
                <Route
                  path="/yo/bitacora/:entryId/editar"
                  element={
                    <RequireSession>
                      <IllnessLogEditPage />
                    </RequireSession>
                  }
                />
                <Route
                  path="/personas/:accountId/bitacora"
                  element={
                    <RequireSession>
                      <IllnessLogPage />
                    </RequireSession>
                  }
                />
                <Route
                  path="/children/:childId/cartilla"
                  element={
                    <RequireSession>
                      <VaccinationCardPage />
                    </RequireSession>
                  }
                />
                <Route
                  path="/children/:childId/historial"
                  element={
                    <RequireSession>
                      <RequireConnection>
                        <HistoryPage />
                      </RequireConnection>
                    </RequireSession>
                  }
                />
                <Route
                  path="/children/:childId/consultations/new"
                  element={
                    <RequireSession>
                      <NewConsultationPage />
                    </RequireSession>
                  }
                />
                <Route
                  path="/consultations/:consultationId"
                  element={
                    <RequireSession>
                      <ConsultationDetailPage />
                    </RequireSession>
                  }
                />
                <Route
                  path="/consultations/:consultationId/editar"
                  element={
                    <RequireSession>
                      <EditConsultationPage />
                    </RequireSession>
                  }
                />
                <Route
                  path="/children/:childId/suplementos/nueva"
                  element={
                    <RequireSession>
                      <RoutineFormPage kind="supplement" />
                    </RequireSession>
                  }
                />
                <Route
                  path="/children/:childId/actividades/nueva"
                  element={
                    <RequireSession>
                      <RoutineFormPage kind="activity" />
                    </RequireSession>
                  }
                />
                {/* specs/058: the person's own profile — their consultations, supplements and activities. */}
                <Route
                  path="/yo"
                  element={
                    <RequireSession>
                      <ProfilePage />
                    </RequireSession>
                  }
                />
                <Route
                  path="/yo/consultas/nueva"
                  element={
                    <RequireSession>
                      <NewConsultationPage own />
                    </RequireSession>
                  }
                />
                <Route
                  path="/yo/historial"
                  element={
                    <RequireSession>
                      <RequireConnection>
                        <HistoryPage own />
                      </RequireConnection>
                    </RequireSession>
                  }
                />
                {/* Somebody of the family who shares their own consultations with the session (specs/058). */}
                <Route
                  path="/personas/:accountId"
                  element={
                    <RequireSession>
                      <SharedProfilePage />
                    </RequireSession>
                  }
                />
                <Route
                  path="/personas/:accountId/historial"
                  element={
                    <RequireSession>
                      <RequireConnection>
                        <HistoryPage />
                      </RequireConnection>
                    </RequireSession>
                  }
                />
                {/* specs/056 and 058: «Mi día», «Mis suplementos» and «Mis actividades» are the profile now; old links and reminders still land. */}
                <Route path="/mi-dia" element={<ProfileRedirect />} />
                <Route path="/mis-suplementos" element={<Navigate to="/yo#suplementos" replace />} />
                <Route path="/mis-actividades" element={<Navigate to="/yo#actividades" replace />} />
                <Route
                  path="/mis-suplementos/nueva"
                  element={
                    <RequireSession>
                      <RoutineFormPage kind="supplement" personal />
                    </RequireSession>
                  }
                />
                <Route
                  path="/mis-actividades/nueva"
                  element={
                    <RequireSession>
                      <RoutineFormPage kind="activity" personal />
                    </RequireSession>
                  }
                />
                <Route
                  path="/suplementos/:routineId"
                  element={
                    <RequireSession>
                      <RoutineDetailPage />
                    </RequireSession>
                  }
                />
                <Route
                  path="/actividades/:routineId"
                  element={
                    <RequireSession>
                      <RoutineDetailPage />
                    </RequireSession>
                  }
                />
                <Route
                  path="/suplementos/:routineId/editar"
                  element={
                    <RequireSession>
                      <RoutineFormPage />
                    </RequireSession>
                  }
                />
                <Route
                  path="/actividades/:routineId/editar"
                  element={
                    <RequireSession>
                      <RoutineFormPage />
                    </RequireSession>
                  }
                />
                <Route
                  path="/citas/:appointmentId/editar"
                  element={
                    <RequireSession>
                      <AppointmentFormPage />
                    </RequireSession>
                  }
                />
                <Route
                  path="/consultations/:consultationId/cita/nueva"
                  element={
                    <RequireSession>
                      <AppointmentFormPage />
                    </RequireSession>
                  }
                />
                <Route
                  path="/children/:childId/citas/nueva"
                  element={
                    <RequireSession>
                      <AppointmentFormPage />
                    </RequireSession>
                  }
                />
                <Route
                  path="/children/:childId/citas"
                  element={
                    <RequireSession>
                      <AppointmentHistoryPage />
                    </RequireSession>
                  }
                />
                <Route
                  path="/familia"
                  element={
                    <RequireSession>
                      <RequireConnection>
                        <FamilyPage />
                      </RequireConnection>
                    </RequireSession>
                  }
                />
                {/* Specs/074: what to do with the children of one's own after joining a family, and the merge itself. */}
                <Route
                  path="/familia/como-seguir"
                  element={
                    <RequireSession>
                      <RequireConnection>
                        <HowToContinuePage />
                      </RequireConnection>
                    </RequireSession>
                  }
                />
                <Route
                  path="/familia/unir"
                  element={
                    <RequireSession>
                      <RequireConnection>
                        <MergeFlow />
                      </RequireConnection>
                    </RequireSession>
                  }
                />
                {/* Public on purpose: an invitation is opened before the person has a session; the page itself asks for one. */}
                <Route path="/familia/invitacion" element={<InvitationPage />} />
                {/* A child's own phone (specs/047): no Clerk session and no parents' shell; it carries its own credential. Each of these
                  routes is also in CHILD_PAGES of vite.config.ts, so its HTML names the child's manifest (the installed app starts at /hijo). */}
                <Route path="/hijo" element={<RedeemPage />} />
                <Route path="/hijo/hoy" element={<ChildTodayPage />} />
                {/* specs/085: the screen of a tapped dose reminder; public: the reminder's own token is its permission. */}
                <Route path="/toma" element={<DoseNoticePage />} />
                {/* specs/105: what a family's link shows a doctor; public (the doctor has no account): the token in the # is its permission. */}
                <Route path="/medico" element={<DoctorViewPage />} />
                <Route path="/" element={<Navigate to="/signup" replace />} />
                {/* The plans (specs/034): every "Ver el plan completo" lands here. */}
                <Route
                  path="/planes"
                  element={
                    <RequireSession>
                      <RequireConnection>
                        <PlansPage />
                      </RequireConnection>
                    </RequireSession>
                  }
                />
                {/* Specs/070: download all the data and delete the account. */}
                <Route
                  path="/cuenta"
                  element={
                    <RequireSession>
                      <RequireConnection>
                        <AccountPage />
                      </RequireConnection>
                    </RequireSession>
                  }
                />
                <Route
                  path="/cuenta/eliminar"
                  element={
                    <RequireSession>
                      <RequireConnection>
                        <DeleteAccountPage />
                      </RequireConnection>
                    </RequireSession>
                  }
                />
                {/* Where the payment provider sends the person back (specs/045): it only asks the server what happened. */}
                <Route
                  path="/planes/regreso"
                  element={
                    <RequireSession>
                      <PaymentReturnPage />
                    </RequireSession>
                  }
                />
                {/* The fake provider's payment page: only in the E2E and development builds (VITE_PAYMENTS_FAKE), never in production. */}
                {import.meta.env.VITE_PAYMENTS_FAKE === 'true' && (
                  <Route path="/planes/pago-de-prueba" element={<FakeCheckoutPage />} />
                )}
                {/* Only in the E2E build (VITE_TEST_ERROR_ROUTE): they break on purpose to see the error screen (specs/072). Never in DEV or
                  production. `/__prueba-error` inside AppShell (A, D, E, F); `/__prueba-error/pagina` without it (B); `/hijo/__prueba-error`
                  on the child's phone's address (C). */}
                {import.meta.env.VITE_TEST_ERROR_ROUTE === 'true' && (
                  <>
                    <Route
                      path="/__prueba-error"
                      element={
                        <AppShell>
                          <ErrorTestPage />
                        </AppShell>
                      }
                    />
                    <Route path="/__prueba-error/pagina" element={<ErrorTestPage />} />
                    <Route path="/hijo/__prueba-error" element={<ErrorTestPage />} />
                  </>
                )}
                <Route
                  path="*"
                  element={
                    <MessagePage
                      title="Esta página no existe"
                      message="Revisa la dirección o vuelve a tu home."
                    />
                  }
                />
              </Routes>
            </AcceptanceGate>
          </PausedAccountGate>
        </RenderErrorBoundary>
      </BrowserRouter>
    </QueryClientProvider>
  )
}

export default App
