import { createClient } from '@supabase/supabase-js'

// All browser connections are supplied by Vercel environment variables.
// Preview is configured to use the isolated staging project; Production keeps its own values.
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey)

export const supabase = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey)
  : null

// Keep delegated employee authentication separate from the platform administrator session.
export const delegatedSupabase = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, { auth: { storageKey: 'alwan-delegated-employee-auth' } })
  : null
