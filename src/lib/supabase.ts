import { createClient } from '@supabase/supabase-js'

// منصة ألوان الكناري — مشروع المصادقة الذي يحتوي حساب المدير المعتمد.
const supabaseUrl = 'https://orcfuwzzxynflncydnig.supabase.co'
const supabaseAnonKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im9yY2Z1d3p6eHluZmxuY3lkbmlnIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY5MTg0NzYsImV4cCI6MjExMjQ5NDQ3Nn0.R1nUzIIQHHx1TlDBT3Wmv3aBSTrEHPhjucZHhM1aByg'

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey)

export const supabase = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey)
  : null

// Keep delegated employee authentication separate from the platform administrator session.
export const delegatedSupabase = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, { auth: { storageKey: 'alwan-delegated-employee-auth' } })
  : null
