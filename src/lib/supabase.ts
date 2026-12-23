import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { purgeLegacyLocalSecrets } from '../utils/security';

const rawUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() ?? '';
const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() ?? '';

// Normalize URL in case user provided /rest/v1/ suffix
const supabaseUrl = rawUrl.replace(/\/rest\/v1\/?$/i, '');

// Remove legacy persisted auth/PAT tokens from localStorage on startup
purgeLegacyLocalSecrets();

const safeSessionStorage = {
  getItem: (key: string): string | null => {
    try {
      return typeof window !== 'undefined' ? window.sessionStorage.getItem(key) : null;
    } catch {
      return null;
    }
  },
  setItem: (key: string, value: string): void => {
    try {
      if (typeof window !== 'undefined') {
        window.sessionStorage.setItem(key, value);
      }
    } catch {
      // Ignore quota/privacy errors
    }
  },
  removeItem: (key: string): void => {
    try {
      if (typeof window !== 'undefined') {
        window.sessionStorage.removeItem(key);
      }
    } catch {
      // Ignore storage errors
    }
  },
};

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        // Store admin session only for the lifetime of this browser tab (cleared on close/exit)
        storage: safeSessionStorage,
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
      },
    })
  : null;
