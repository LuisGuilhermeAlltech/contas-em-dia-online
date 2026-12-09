import { createClient } from '@supabase/supabase-js';
import { pixUrl, pixPublishableKey } from './pixConfig';

// Keep the old storage key so a valid session already in this tab still works.
export const siteSession = createClient(pixUrl, pixPublishableKey, {
  auth: { storage: sessionStorage, storageKey: 'contas-em-dia-pix', detectSessionInUrl: false },
});
