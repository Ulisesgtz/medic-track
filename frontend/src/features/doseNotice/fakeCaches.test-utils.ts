/** A CacheStorage that keeps its entries in memory, with the few methods the notice store uses (specs/085). */
export function fakeStorage() {
  const entries = new Map<string, string>()
  const opened: string[] = []
  const cache = {
    put: async (key: string, response: Response) => void entries.set(key, await response.text()),
    match: async (key: string | Request) => {
      const text = entries.get(typeof key === 'string' ? key : key.url)
      return text === undefined ? undefined : new Response(text)
    },
    delete: async (key: string | Request) => entries.delete(typeof key === 'string' ? key : key.url),
    keys: async () => [...entries.keys()].map((url) => ({ url }) as Request),
  }
  const storage = { open: async (name: string) => (opened.push(name), cache as unknown as Cache) }
  return { storage, entries, opened }
}

/** Makes `caches` (the global) this storage. */
export function stubCaches(storage: unknown) {
  Object.defineProperty(globalThis, 'caches', { value: storage, configurable: true })
}
