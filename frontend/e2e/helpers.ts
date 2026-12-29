import { clerk, setupClerkTestingToken } from '@clerk/testing/playwright'
import { expect, test as base, type APIRequestContext, type Page } from '@playwright/test'
import { Client } from 'pg'
import { createClerkUser, deleteUsersByEmail, E2E_MARKER, E2E_PASSWORD, E2E_VERIFICATION_CODE, pruneOldE2EUsers, retryWhileRateLimited } from './clerkApi'

export { E2E_PASSWORD, expect }

// Every address `uniqueEmail` hands out in this worker (a worker runs one test at a time).
const madeInThisTest: string[] = []

/**
 * `test` of the E2E suite: Playwright's own plus an automatic step that deletes the Clerk users the
 * test made once it ends, pass or fail. Import it from here, not from `@playwright/test`.
 */
export const test = base.extend<{ deleteTestUsers: void }>({
  deleteTestUsers: [
    // Playwright needs the (empty) destructuring to know this fixture takes no others.
    // eslint-disable-next-line no-empty-pattern
    async ({}, use) => {
      await use()
      await deleteUsersByEmail(madeInThisTest.splice(0))
    },
    { auto: true },
  ],
})

/**
 * The app has two separate designs (see frontend/CLAUDE.md, "Web y móvil"):
 * the phone mocks below 900px and the web mocks from 900px. Every E2E flow
 * that touches a screen runs once per design, so neither can silently break.
 */
export const designs = [
  { name: 'móvil', viewport: { width: 390, height: 844 }, isWeb: false },
  { name: 'web', viewport: { width: 1280, height: 800 }, isWeb: true },
] as const

const API = 'http://localhost:8080'

/** The plan of an account (specs/029). The seeds are `paid` unless a test is about what the free plan leaves out. */
export type Plan = 'free' | 'paid'

/**
 * Gives an account the plan straight in the database the backend uses (CI's `DATABASE_URL`; locally the dev database
 * of backend/CLAUDE.md): there is no endpoint to change a plan, payments are future work. Test accounts only.
 */
export async function setAccountPlan(accountId: string, plan: Plan) {
  const client = new Client({
    connectionString: process.env.DATABASE_URL ?? 'postgres://root:abcd1234@localhost:5432/pediTrack?sslmode=disable',
  })
  await client.connect()
  try {
    const result = await client.query('UPDATE accounts SET plan = $1 WHERE id = $2', [plan, accountId])
    expect(result.rowCount, `the account ${accountId} exists`).toBe(1)
  } finally {
    await client.end()
  }
}

/**
 * Gives an account an **active** subscription that renews in a year (specs/096), straight in the database, so a test can
 * start from «a person who already pays» without going through the fake provider's payment page. The API runs with
 * `PAYMENTS_DRIVER=fake`, which doesn't know this subscription: canceling it is a call the fake answers «not found», which the
 * service counts as canceled (`Service.Cancel`). `last_checked_at` is set so the reconciliation leaves it alone. Test accounts only.
 */
export async function seedActiveSubscription(accountId: string) {
  const client = new Client({
    connectionString: process.env.DATABASE_URL ?? 'postgres://root:abcd1234@localhost:5432/pediTrack?sslmode=disable',
  })
  await client.connect()
  try {
    await client.query(
      `INSERT INTO subscriptions (account_id, provider, provider_subscription_id, status, paid_through, next_renewal_at, last_checked_at)
       VALUES ($1, 'fake', $2, 'active', now() + interval '1 year', now() + interval '1 year', now())`,
      [accountId, `fake_seed_${accountId}`],
    )
    const result = await client.query(`UPDATE accounts SET plan = 'paid', plan_source = 'subscription' WHERE id = $1`, [accountId])
    expect(result.rowCount, `the account ${accountId} exists`).toBe(1)
  } finally {
    await client.end()
  }
}

/**
 * A fresh, recognisable test address: the marker lets the global teardown delete every user
 * the suite made, and `+clerk_test` makes Clerk accept the fixed verification code.
 */
export const uniqueEmail = (prefix: string) => {
  const email = `${prefix}.${E2E_MARKER}.${Date.now()}${Math.random().toString(36).slice(2, 7)}+clerk_test@example.com`
  madeInThisTest.push(email)
  return email
}

interface SignupData {
  firstName?: string
  lastName?: string
  email?: string
  child?: { firstName: string; lastName: string; birthDate: string }
}

/** Ticks the three boxes of specs/111, in whichever form that creates an account is on screen. */
export async function tickAcceptance(page: Page) {
  const boxes = page.getByRole('group', { name: 'Antes de crear tu cuenta' }).getByRole('checkbox')
  await expect(boxes).toHaveCount(3)
  for (const box of await boxes.all()) await box.check()
}

/** The `legalAcceptance` of `POST /accounts` (specs/111), with the versions the API says are current. */
export async function currentAcceptance(request: APIRequestContext) {
  const res = await request.get(`${API}/legal/current`)
  expect(res.ok(), `GET /legal/current -> ${res.status()}`).toBeTruthy()
  const { terms, privacy, consent } = await res.json()
  return {
    termsVersion: terms.version as string,
    privacyVersion: privacy.version as string,
    consentVersion: consent.version as string,
    acceptsDocuments: true,
    consentsHealthData: true,
    declaresAdultAndAuthority: true,
  }
}

/** Creates the account of the tutor whose token this is, accepting the current documents. */
async function createAccountViaApi(request: APIRequestContext, token: string, account: Record<string, unknown>) {
  return apiPost(request, token, '/accounts', { ...account, legalAcceptance: await currentAcceptance(request) })
}

/** Fills the signup form (the same fields in both designs), with its three boxes ticked, without submitting it. */
export async function fillSignup(page: Page, data: SignupData = {}) {
  await page.getByLabel('Tu nombre').fill(data.firstName ?? 'Ana')
  await page.getByLabel('Tu apellido').fill(data.lastName ?? 'Gómez')
  await page.getByLabel('Correo').fill(data.email ?? uniqueEmail('ana'))
  await page.getByLabel('Contraseña', { exact: true }).fill(E2E_PASSWORD)
  const child = data.child ?? { firstName: 'Luis', lastName: 'Gómez', birthDate: '2020-01-15' }
  await page.locator('#children\\.0\\.firstName').fill(child.firstName)
  await page.locator('#children\\.0\\.lastName').fill(child.lastName)
  await page.locator('#children\\.0\\.birthDate').fill(child.birthDate)
  await tickAcceptance(page)
}

/**
 * Lets the page through Clerk's bot protection (the signup's CAPTCHA is meant to block
 * automation). Every test that submits a Clerk form on the page needs it.
 */
export async function allowClerkOn(page: Page) {
  await pruneOldE2EUsers()
  await setupClerkTestingToken({ page })
}

/**
 * After "Crear cuenta": Clerk may ask for the emailed code first (its email verification setting);
 * a `+clerk_test` address always accepts 424242. Waits until either the code step or /home shows up.
 */
export async function finishEmailVerificationIfAsked(page: Page) {
  const code = page.getByLabel('Código de verificación')
  // Whatever comes first: the code step, the home, or an error the form shows itself.
  await expect(code.or(page.getByRole('heading', { level: 1, name: 'Tus hijos', exact: true })).or(page.getByRole('alert').filter({ hasText: /\S/ }))).toBeVisible({
    timeout: 15_000,
  })
  if (await code.isVisible()) {
    await code.fill(E2E_VERIFICATION_CODE)
    await page.getByRole('button', { name: 'Verificar código' }).click()
  }
}

/** Signs up an account with one child through the real form and waits for the home. */
export async function signUp(page: Page, data: SignupData = {}) {
  await allowClerkOn(page)
  await page.goto('/signup')
  await fillSignup(page, data)
  await page.getByRole('button', { name: 'Crear cuenta' }).click()
  await finishEmailVerificationIfAsked(page)
  await expect(page).toHaveURL(/\/home/, { timeout: 15_000 })
  // The «Antes de empezar» window (specs/071) sits over the home of a new account: confirm it, like `seedAccount` does by API.
  const notice = page.getByRole('dialog', { name: 'Antes de empezar' })
  await notice.getByRole('button', { name: 'Entendido' }).click()
  await expect(notice).toHaveCount(0)
}

/**
 * Signs the page in as an existing Clerk user without going through the login form (a ticket
 * minted with the secret key), then it is a normal signed-in browser. Retried while Clerk rate limits.
 */
export async function signInAs(page: Page, emailAddress: string) {
  // Each try starts from a fresh /login: a refused sign-in can leave Clerk's browser state half way.
  await retryWhileRateLimited(async () => {
    await page.goto('/login')
    await clerk.signIn({ page, emailAddress })
  })
}

/** The signed-in page's session token, the same Bearer token the app sends to the backend. */
export async function sessionToken(page: Page): Promise<string> {
  const token = await page.evaluate(async () => {
    const w = window as unknown as { Clerk: { session: { getToken(): Promise<string | null> } } }
    return w.Clerk.session.getToken()
  })
  if (!token) throw new Error('The page has no Clerk session token')
  return token
}

const authed = (token: string) => ({ Authorization: `Bearer ${token}` })

/** POST to the backend as the signed-in tutor whose token this is. */
export async function apiPost(request: APIRequestContext, token: string, path: string, data: unknown) {
  const res = await request.post(`${API}${path}`, { data, headers: authed(token) })
  expect(res.ok(), `POST ${path} -> ${res.status()} ${await res.text()}`).toBeTruthy()
  return res.json()
}

export const PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='

/**
 * Creates a real Clerk user, signs the page in as them and creates their PediTrack account (with
 * the given children) straight through the API, having already acknowledged the "Antes de empezar"
 * notice unless told otherwise. Returns the session token so a test can keep
 * calling the API as that tutor. The account is `paid` by default, so the free plan's rules (one child, one active
 * treatment at a time, no "solo registro") don't get in the way of tests about something else; pass `plan: 'free'`
 * for the ones about those rules.
 */
export async function seedAccount(
  page: Page,
  children: { firstName: string; lastName: string; birthDate: string }[],
  { acknowledgeDisclaimer = true, plan = 'paid' }: { acknowledgeDisclaimer?: boolean; plan?: Plan } = {},
) {
  const email = uniqueEmail('seed')
  await createClerkUser(email)
  await signInAs(page, email)
  const token = await sessionToken(page)
  const account = await createAccountViaApi(page.context().request, token, { firstName: 'Ana', lastName: 'Morales', children })
  // A new account is always free; `seedAccount` changes it before anything else reads it.
  if (plan !== 'free') await setAccountPlan(account.id, plan)
  if (acknowledgeDisclaimer) {
    // So the "Antes de empezar" notice doesn't sit on top of every screen a test is about.
    await apiPost(page.context().request, token, `/accounts/${account.id}/disclaimer-acceptance`, {
      version: account.disclaimerVersion,
    })
  }
  return { account, token, email }
}

/**
 * Like `seedAccount` with one child (Mateo, born 2021-03-14) and, if asked, a consultation today with
 * three doses of "Amoxicilina" (00:00, 08:00 and 16:00 in the browser's own time zone — the same
 * one the app sends). The page ends up signed in; returns the ids and the session token so a test
 * can keep calling the API as that tutor.
 */
export async function seedChild(
  page: Page,
  {
    withConsultation = true,
    durationDays = 1,
    frequencyHours = 8,
    plan = 'paid',
  }: { withConsultation?: boolean; durationDays?: number; frequencyHours?: number; plan?: Plan } = {},
) {
  const { account, token, email } = await seedAccount(page, [{ firstName: 'Mateo', lastName: 'Morales', birthDate: '2021-03-14' }], { plan })
  const request = page.context().request
  const childId: string = account.children[0].id
  let consultationId: string | undefined
  let medicationId: string | undefined
  if (withConsultation) {
    const now = new Date()
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
    const created = await apiPost(request, token, `/children/${childId}/consultations`, {
      doctorName: 'Dra. Laura Cázares',
      consultDate: today,
      photoBase64: PNG_BASE64,
      notes: 'Fiebre y tos',
      utcOffsetMinutes: -now.getTimezoneOffset() || 0,
      medications: [{ name: 'Amoxicilina', frequencyHours, durationDays, startTime: '00:00' }],
    })
    consultationId = created.id
    medicationId = created.medications[0].id
  }
  return { accountId: account.id as string, childId, consultationId, medicationId, token, email }
}

// ---- specs/032-compartir-con-familia: two people, each in their own browser.

/** The invitation the API gave back (the token is only returned here). */
export interface Invitation {
  id: string
  email: string
  token: string
}

/** The link a person opens to accept: the token in the `#`, as the app builds it. */
export const invitationUrl = (invitation: Invitation) => `/familia/invitacion#${invitation.token}`

/** Invites an e-mail to the family of the tutor whose token this is, through the API. */
export async function inviteViaApi(request: APIRequestContext, token: string, email: string, role: 'tutor' | 'caregiver' = 'tutor'): Promise<Invitation> {
  return apiPost(request, token, '/family/invitations', { email, role })
}

/**
 * A second person: a real Clerk user in a browser context of their own, signed in, with (unless told otherwise) their own
 * PediTrack account and no children. `account: false` leaves them without one, as somebody who arrives from an invitation.
 */
export async function secondPerson(
  browser: import('@playwright/test').Browser,
  design: { viewport: { width: number; height: number } },
  { email = uniqueEmail('familia'), firstName = 'Luis', account = true }: { email?: string; firstName?: string; account?: boolean } = {},
) {
  const context = await browser.newContext({ viewport: design.viewport })
  const page = await context.newPage()
  await allowClerkOn(page)
  await createClerkUser(email)
  await signInAs(page, email)
  const token = await sessionToken(page)
  let accountId: string | undefined
  if (account) {
    const created = await createAccountViaApi(context.request, token, { firstName, lastName: 'Pérez', children: [] })
    accountId = created.id
    // So the "Antes de empezar" notice doesn't sit on top of the screens a test is about.
    await apiPost(context.request, token, `/accounts/${created.id}/disclaimer-acceptance`, { version: created.disclaimerVersion })
  }
  return { context, page, token, email, accountId }
}

/** Accepts an invitation through the API as the person whose token this is. */
export async function acceptViaApi(request: APIRequestContext, token: string, invitation: Invitation) {
  return apiPost(request, token, '/family/invitations/accept', { token: invitation.token })
}

/** Runs a query on the backend's database (test accounts only): what the API doesn't show, like who was reminded of a dose. */
export async function queryDb<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
  const client = new Client({
    connectionString: process.env.DATABASE_URL ?? 'postgres://root:abcd1234@localhost:5432/pediTrack?sslmode=disable',
  })
  await client.connect()
  try {
    return (await client.query(sql, params)).rows as T[]
  } finally {
    await client.end()
  }
}

// ---- specs/033-recordatorios-suplementos-citas: supplement routines.

/** Today as the browser's own time zone reads it, "YYYY-MM-DD", and its UTC offset: what the app sends the server. */
export function localToday(now: Date = new Date()) {
  const pad = (n: number) => String(n).padStart(2, '0')
  return { day: `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`, offset: -now.getTimezoneOffset() }
}

/**
 * Creates a supplement routine of a child through the API as the tutor whose token this is (the child's owner must be on the
 * paid plan). By default a daily 08:00 routine that started today; `overrides` replace any field of the request.
 */
export async function routineViaApi(
  request: APIRequestContext,
  token: string,
  childId: string,
  overrides: Record<string, unknown> = {},
): Promise<{ id: string; name: string; doses: { id: string; scheduledAt: string; taken: boolean }[] }> {
  const { day, offset } = localToday()
  return apiPost(request, token, `/children/${childId}/routines`, {
    kind: 'supplement',
    name: 'Vitamina D',
    note: '',
    period: 'daily',
    times: ['08:00'],
    weekdays: [],
    windowStart: null,
    windowEnd: null,
    intervalMinutes: null,
    firstDate: day,
    endDate: null,
    utcOffsetMinutes: offset,
    ...overrides,
  })
}

/**
 * Creates an activity of a child (specs/035) through the API as the tutor whose token this is. By default «Tomar agua» every hour
 * from 00:00 to 23:00 every day, starting today — so that a dose is always there to mark whatever the hour of the test.
 */
export async function activityViaApi(
  request: APIRequestContext,
  token: string,
  childId: string,
  overrides: Record<string, unknown> = {},
): Promise<{ id: string; name: string; doses: { id: string; scheduledAt: string; taken: boolean }[] }> {
  return routineViaApi(request, token, childId, {
    kind: 'activity',
    activityType: 'habits',
    name: 'Tomar agua',
    period: 'window',
    times: [],
    windowStart: '00:00',
    windowEnd: '23:00',
    intervalMinutes: 60,
    ...overrides,
  })
}

// ---- specs/033-recordatorios-suplementos-citas, parte 2: next appointment.

/** A date `days` from today in the browser's own zone, "YYYY-MM-DD". */
export function localDayAfter(days: number, now: Date = new Date()) {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + days)
  return localToday(d).day
}

/**
 * Creates the next appointment of a consultation through the API as the tutor whose token this is (the owner must be on the paid
 * plan). By default `days` from today at 10:30 with the two default notices; `overrides` replace any field of the request.
 */
export async function appointmentViaApi(
  request: APIRequestContext,
  token: string,
  consultationId: string,
  { days = 5, time = '10:30', ...overrides }: { days?: number; time?: string } & Record<string, unknown> = {},
): Promise<{ id: string }> {
  const [h, m] = time.split(':').map(Number)
  const now = new Date()
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, h, m)
  return apiPost(request, token, `/consultations/${consultationId}/appointments`, {
    startsAt: start.toISOString(),
    utcOffsetMinutes: -start.getTimezoneOffset(),
    note: 'Revisión de oído',
    ...overrides,
  })
}

// ---- specs/033-recordatorios-suplementos-citas, parte 3: the person's own routines.

/**
 * Creates a routine for the person themselves (no child) through the API as the account whose token this is (their own plan, or
 * the paid family's they belong to, must be paid). By default a daily 08:00 routine that started today.
 */
export async function personalRoutineViaApi(
  request: APIRequestContext,
  token: string,
  accountId: string,
  overrides: Record<string, unknown> = {},
): Promise<{ id: string; name: string; doses: { id: string; scheduledAt: string; taken: boolean }[] }> {
  const { day, offset } = localToday()
  return apiPost(request, token, `/accounts/${accountId}/routines`, {
    kind: 'supplement',
    name: 'Omega 3',
    note: '',
    period: 'daily',
    times: ['08:00'],
    weekdays: [],
    windowStart: null,
    windowEnd: null,
    intervalMinutes: null,
    firstDate: day,
    endDate: null,
    utcOffsetMinutes: offset,
    ...overrides,
  })
}

/** The person's own activity (specs/035): every hour of the day by default, starting today. */
export async function personalActivityViaApi(
  request: APIRequestContext,
  token: string,
  accountId: string,
  overrides: Record<string, unknown> = {},
) {
  return personalRoutineViaApi(request, token, accountId, {
    kind: 'activity',
    activityType: 'habits',
    name: 'Pararse a estirar',
    period: 'window',
    times: [],
    windowStart: '00:00',
    windowEnd: '23:00',
    intervalMinutes: 60,
    ...overrides,
  })
}

/** Picks the type of an activity in its form (specs/075): the pills are labels with a hidden radio, so the label is tapped. */
export async function pickActivityType(page: Page, name: string) {
  await page.locator('label', { hasText: new RegExp(`^${name}$`) }).click()
}

/**
 * Chooses «HH:MM» in a TimeField (the grid of hours and minutes that replaced the browser's own time popup): open the field by its
 * name, tap the hour, tap the minutes (which closes it). `name` is the field's label.
 */
export async function pickTime(page: Page, name: string, time: string) {
  const [h, m] = time.split(':')
  await page.getByRole('button', { name, exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Elegir hora' })
  await dialog.getByRole('group', { name: 'Hora', exact: true }).getByRole('button', { name: h, exact: true }).click()
  await dialog.getByRole('group', { name: 'Minutos', exact: true }).getByRole('button', { name: m, exact: true }).click()
  await expect(dialog).toHaveCount(0)
}

// ---- specs/047-dispositivo-del-hijo: the child's phone (no Clerk, no e-mail, no password).

/** The one-use link a parent made for a child's phone (the token only exists in this answer). */
export interface ChildDeviceLink {
  id: string
  name: string
  token: string
}

/** The address the child's phone opens: the token in the `#`, as the app builds it. */
export const childLinkUrl = (link: ChildDeviceLink) => `/hijo#${link.token}`

/** Makes a child's device link through the API as the tutor whose token this is. */
export async function childDeviceLinkViaApi(request: APIRequestContext, token: string, childId: string, name = 'Teléfono de Mateo'): Promise<ChildDeviceLink> {
  return apiPost(request, token, `/children/${childId}/device-links`, { name })
}

/** Redeems a link through the API (no session at all) and returns the phone's credential. */
export async function redeemChildLinkViaApi(request: APIRequestContext, linkToken: string): Promise<string> {
  const got = await request.post(`${API}/child-device/redeem`, { data: { token: linkToken } })
  expect(got.ok(), `redeem -> ${got.status()}`).toBeTruthy()
  return (await got.json()).credential as string
}

// ---- specs/046-cartilla-vacunacion: the child's vaccination card.

/** Records a dose of a child's vaccination card through the API as the tutor whose token this is (BCG on 2024-01-15 unless overridden). */
export async function vaccinationViaApi(
  request: APIRequestContext,
  token: string,
  childId: string,
  overrides: Record<string, unknown> = {},
): Promise<{ id: string; name: string }> {
  return apiPost(request, token, `/children/${childId}/vaccinations`, {
    vaccineCode: 'bcg',
    customName: '',
    appliedOn: '2024-01-15',
    doseNumber: null,
    lot: '',
    place: '',
    notes: '',
    ...overrides,
  })
}

/** Saves a photo of the paper card (the small test PNG) through the API. */
export async function vaccinePhotoViaApi(request: APIRequestContext, token: string, childId: string): Promise<{ id: string }> {
  return apiPost(request, token, `/children/${childId}/vaccine-card-photos`, { photoBase64: PNG_BASE64 })
}

/**
 * The web's sidebar once it is there. While the account loads an empty `aside` holds its place (specs/110), so a plain
 * `aside` may be measured just as it is replaced.
 */
export const childrenSidebar = (page: Page) =>
  page.locator('aside').filter({ has: page.getByRole('navigation', { name: 'Tus hijos' }) })

// ---- specs/111-aceptacion-documentos-legales: an account that has to accept again.

/**
 * Leaves an account owing an acceptance, straight in the database: `never` deletes its rows; `outdated` rewrites them with a
 * version that is not listed, which the API takes as not enough (there is only one published version of each document, so there
 * is no older real one, and no change to tell). Test accounts only.
 */
export async function makeAcceptancePending(accountId: string, kind: 'never' | 'outdated') {
  const sql =
    kind === 'never'
      ? 'DELETE FROM legal_acceptances WHERE account_id = $1 RETURNING id'
      : `UPDATE legal_acceptances SET terms_version = '2000-01-01', privacy_version = '2000-01-01', consent_version = '2000-01-01'
          WHERE account_id = $1 RETURNING id`
  expect(await queryDb(sql, [accountId]), `the account ${accountId} had accepted`).not.toHaveLength(0)
}

// ---- specs/011-recordatorios-push: the browser's push subscription, stubbed.

/**
 * Stubs the permission prompt (always granted), the service worker registration and the push
 * subscription of this page. Service workers are blocked in every E2E (playwright.config.ts: with one
 * controlling the page, WebKit's page.route misses Clerk's requests and sign-in fails), so the
 * registration the app waits for is a stand-in too.
 */
export async function stubBrowserPush(page: Page) {
  await page.addInitScript(() => {
    if (typeof PushManager === 'undefined' || typeof Notification === 'undefined') return
    const registration = { pushManager: PushManager.prototype } as unknown as ServiceWorkerRegistration
    const container = navigator.serviceWorker ?? ({} as ServiceWorkerContainer)
    Object.defineProperty(container, 'ready', { configurable: true, get: () => Promise.resolve(registration) })
    container.getRegistration = async () => registration
    if (!('serviceWorker' in navigator)) {
      Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: container })
    }
    let permission: NotificationPermission = 'default'
    Object.defineProperty(Notification, 'permission', { configurable: true, get: () => permission })
    Notification.requestPermission = async () => {
      permission = 'granted'
      return permission
    }
    const endpoint = `https://fcm.googleapis.com/fcm/send/e2e-${Math.random().toString(36).slice(2)}`
    let current: PushSubscription | null = null
    const make = () =>
      ({
        endpoint,
        expirationTime: null,
        toJSON: () => ({ endpoint, expirationTime: null, keys: { p256dh: 'e2e-p256dh', auth: 'e2e-auth' } }),
        unsubscribe: async () => {
          current = null
          return true
        },
      }) as unknown as PushSubscription
    PushManager.prototype.subscribe = async function () {
      current = make()
      return current
    }
    PushManager.prototype.getSubscription = async function () {
      return current
    }
  })
}
