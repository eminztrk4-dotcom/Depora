/// <reference types="vite/client" />
import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY

const preference = 'depora.remember'
export function getRememberMe() {
  try { return localStorage.getItem(preference) !== 'no' }
  catch { return false }
}

export function setRememberMe(value: boolean) {
  try { localStorage.setItem(preference, value ? 'yes' : 'no') }
  catch { /* Depolama engelliyse yalnız açık sekmede çalışır. */ }
}

// Her bağlantı kendi tek kullanımlık tercih kaydını taşır. URL tek başına onay değildir.
const prefix = 'depora.email.'
export function emailRedirect(remember: boolean) {
  const redirect = new URL('http://localhost:3000')
  if (remember) {
    const id = crypto.randomUUID()
    try {
      for (const key of Object.keys(localStorage)) {
        if (key.startsWith(prefix) && Number(localStorage.getItem(key)) <= Date.now())
          localStorage.removeItem(key)
      }
      localStorage.setItem(prefix + id, String(Date.now() + 3600000))
      redirect.searchParams.set('request', id)
    } catch { /* Tercih doğrulanamazsa geçici oturum. */ }
  }
  return redirect.href
}

function callbackPreference() {
  if (!new URLSearchParams(location.hash.slice(1)).has('access_token')) return undefined
  const url = new URL(location.href)
  const id = url.searchParams.get('request')
  if (!id) return false
  url.searchParams.delete('request')
  history.replaceState(history.state, '', url)
  try {
    const until = Number(localStorage.getItem(prefix + id))
    localStorage.removeItem(prefix + id)
    return until > Date.now()
  } catch { return false }
}

let pending = callbackPreference()
export function passwordPreference(value: boolean | undefined) {
  pending = value
}
const isolated = 'depora.tabOnly'
const memory = new Map<string, string>()
const storage = {
  getItem(key: string) {
    try {
      const tabOnly = key.endsWith('-auth-token') && sessionStorage.getItem(isolated)
      return sessionStorage.getItem(key) ?? (tabOnly ? null : localStorage.getItem(key)) ?? memory.get(key) ?? null
    } catch { return memory.get(key) ?? null }
  },
  setItem(key: string, value: string) {
    try {
      // Yenileme sırasında mevcut oturumun saklama biçimini koru.
      const choice = key.endsWith('-auth-token') ? pending : undefined
      if (choice !== undefined) pending = undefined
      const persistent = choice ?? (sessionStorage.getItem(key) === null && localStorage.getItem(key) !== null)
      const target = persistent ? localStorage : sessionStorage
      const other = persistent ? sessionStorage : localStorage
      if (choice !== undefined) {
        other.removeItem(key)
        sessionStorage.removeItem(isolated)
      }
      target.setItem(key, value)
      memory.delete(key)
    } catch { memory.set(key, value) }
  },
  removeItem(key: string) {
    memory.delete(key)
    try {
      const tabOnly = sessionStorage.getItem(key) !== null || sessionStorage.getItem(isolated)
      if (tabOnly && key.endsWith('-auth-token')) sessionStorage.setItem(isolated, '1')
      const target = tabOnly ? sessionStorage : localStorage
      target.removeItem(key)
    } catch { /* Depolama engelli. */ }
  },
}
export const supabase = url && key?.startsWith('sb_publishable_')
  ? createClient(url, key, {
      auth: { storage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    })
  : null






