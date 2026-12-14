import { supabase } from './supabase';

// Vehicle columns loaded with a client
export const CAR_FIELDS = 'id, client_id, plate, make, model, year, vin, engine_type, qr_token';

// The signed-in user's workshop id: from the device first, then from the profile when online
export async function resolveWorkshopId(isOnline) {
  let workshopId = localStorage.getItem('sonic_workshop_id');
  if (!workshopId && isOnline) {
    const { data: { user } } = await supabase.auth.getUser();
    const { data: profile } = await supabase.from('profiles').select('workshop_id').eq('id', user.id).single();
    if (profile?.workshop_id) {
      workshopId = profile.workshop_id;
      localStorage.setItem('sonic_workshop_id', workshopId);
    }
  }
  return workshopId;
}

export function readCache(key, fallback = null) {
  try { return JSON.parse(localStorage.getItem(key) || 'null') ?? fallback; } catch { return fallback; }
}

export function writeCache(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage full: ignore */ }
}
