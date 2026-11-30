import { existsSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))

const CLERK_API = 'https://api.clerk.com/v1'

/**
 * E2E accounts are recognisable by this marker in their email, which is the only thing the
 * cleanup ever deletes by. `+clerk_test` makes Clerk treat the address as a test one: the
 * email verification code is always 424242 and no real email is sent.
 */
export const E2E_MARKER = 'peditrack-e2e'
export const E2E_VERIFICATION_CODE = '424242'
/** Long and random enough to pass Clerk's rules and its compromised-password check. */
export const E2E_PASSWORD = 'PruebaE2e-7kQ!xz2'

/**
 * Local runs read the same `.env.local` files the app already uses, so nobody has to export the
 * keys by hand; in CI they come from repository secrets and these files don't exist.
 */
export function loadLocalEnv() {
  const read = (file: string) => {
    const path = resolve(HERE, file)
    if (!existsSync(path)) return {} as Record<string, string>
    return Object.fromEntries(
      readFileSync(path, 'utf8')
        .split(/\r?\n/)
        .filter((line) => /^[A-Z_]+=/.test(line))
        .map((line) => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1).trim()]),
    )
  }
  const frontend = read('../.env.local')
  const backend = read('../../backend/.env.local')
  process.env.CLERK_PUBLISHABLE_KEY ??= process.env.VITE_CLERK_PUBLISHABLE_KEY ?? frontend.VITE_CLERK_PUBLISHABLE_KEY
  process.env.VITE_CLERK_PUBLISHABLE_KEY ??= process.env.CLERK_PUBLISHABLE_KEY
  process.env.CLERK_SECRET_KEY ??= backend.CLERK_SECRET_KEY
  // The reminder screen's E2E signs the action tokens the way the API does (specs/085): the same secret the API under test runs with.
  process.env.REMINDER_ACTION_SECRET ??= backend.REMINDER_ACTION_SECRET
}

function secretKey() {
  const key = process.env.CLERK_SECRET_KEY
  if (!key) throw new Error('CLERK_SECRET_KEY is not set: the E2E suite creates its test users in the Clerk development instance')
  // The suite creates and DELETES users: never let it near a production instance.
  if (!key.startsWith('sk_test_')) throw new Error('The E2E suite only runs against a Clerk development instance (sk_test_ key)')
  return key
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/**
 * What Clerk answers when it is overloaded rather than when something is wrong: a 429 / "Too Many Requests", a 502/503/504
 * ("Service Unavailable"), and what its browser sign-in says when the request behind it was refused that way ("Sign-in with
 * ticket failed. Status: null", "Failed to sign in"). Seen in PRs 76 and 77: the sign-in failed and the next try passed.
 */
export const CLERK_TRANSIENT = /(-> 429:|-> 50[234]:|too many requests|service unavailable|sign-in with ticket failed|failed to sign in)/i

/**
 * Runs `attempt` again, with a growing pause, while it fails because Clerk is overloaded (CLERK_TRANSIENT). The suite hits
 * Clerk's real servers hundreds of times per run, and the limit is shared with every other run and with local runs, so a burst
 * of refusals is expected now and then — it is not a failure of the app. Any other error is thrown at once.
 */
export async function retryWhileRateLimited<T>(attempt: () => Promise<T>, waitsMs = [1_000, 2_000, 4_000, 8_000]): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      return await attempt()
    } catch (error) {
      const rateLimited = error instanceof Error && CLERK_TRANSIENT.test(error.message)
      if (!rateLimited || i >= waitsMs.length) throw error
      await sleep(waitsMs[i] + Math.random() * 500)
    }
  }
}

function clerkFetch(path: string, init: RequestInit = {}) {
  return retryWhileRateLimited(() => clerkFetchOnce(path, init))
}

async function clerkFetchOnce(path: string, init: RequestInit) {
  const res = await fetch(`${CLERK_API}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${secretKey()}`, 'Content-Type': 'application/json', ...init.headers },
  })
  if (!res.ok) throw new Error(`Clerk API ${init.method ?? 'GET'} ${path} -> ${res.status}: ${await res.text()}`)
  return res.status === 204 ? null : res.json()
}

/**
 * Deletes one user. Already gone (404) counts as deleted: another process sharing the instance — a
 * worker's own cleanup, or another run — may have removed it between listing and deleting.
 */
async function deleteUser(id: string) {
  try {
    await clerkFetch(`/users/${id}`, { method: 'DELETE' })
  } catch (error) {
    if (!(error instanceof Error && / -> 404:/.test(error.message))) throw error
  }
}

/** Creates a verified Clerk user, so a test can sign in as them without going through the signup form. */
export async function createClerkUser(email: string) {
  await pruneOldE2EUsers()
  return clerkFetch('/users', {
    method: 'POST',
    body: JSON.stringify({
      email_address: [email],
      password: E2E_PASSWORD,
      skip_password_checks: true,
      first_name: 'Ana',
      last_name: 'Prueba',
    }),
  }) as Promise<{ id: string }>
}

interface ClerkUser {
  id: string
  created_at: number
  email_addresses: { email_address: string }[]
}

/**
 * Deletes the users this suite created (now or in an earlier, interrupted run) that are at least
 * `olderThanMs` old. The development instance is capped at 100 users in total, so the suite can't
 * just let them pile up until the end of the run.
 */
export async function deleteE2EUsers(olderThanMs = 0) {
  let deleted = 0
  const cutoff = Date.now() - olderThanMs
  for (;;) {
    const users = (await clerkFetch(`/users?query=${E2E_MARKER}&limit=100`)) as ClerkUser[]
    const mine = users.filter(
      (u) => u.created_at <= cutoff && u.email_addresses.some((e) => e.email_address.includes(E2E_MARKER)),
    )
    if (mine.length === 0) return deleted
    for (const user of mine) {
      await deleteUser(user.id)
      deleted += 1
    }
  }
}

/**
 * Deletes the users with exactly these addresses. Each test does it for the ones it made as soon as
 * it ends (see `test` in helpers.ts), so the users of the run never add up towards the 100 cap.
 */
export async function deleteUsersByEmail(emails: string[]) {
  for (const email of emails) {
    try {
      const users = (await clerkFetch(`/users?email_address=${encodeURIComponent(email)}`)) as ClerkUser[]
      for (const user of users) await deleteUser(user.id)
    } catch {
      // Best effort: the age-based pruning and the global teardown still catch anything left.
    }
  }
}

let lastPrune = 0

/**
 * Called from the tests themselves (each worker keeps its own clock): every so often it deletes the
 * test users older than a few minutes — long finished, since a test lasts well under one — so the
 * instance's 100-user cap is never reached however many tests run. A failure here never fails a test.
 */
export async function pruneOldE2EUsers() {
  if (Date.now() - lastPrune < 30_000) return
  lastPrune = Date.now()
  try {
    await deleteE2EUsers(3 * 60_000)
  } catch {
    // Best effort: the run's own global teardown still deletes everything at the end.
  }
}
