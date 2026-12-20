import { createClient } from '@supabase/supabase-js';

export const SUPABASE_URL = 'https://xoasozwbdcfmnhnvwxaa.supabase.co';
export const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_dOBzdWIq8zrrRqADIbGeVQ_nxm6MB8x';
export const OAUTH_REDIRECT_URL = 'http://127.0.0.1:54321/auth/callback';

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: {
    flowType: 'pkce',
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: false,
  },
});

export async function loadCloudProfile(user) {
  if (!user) return null;
  const { data, error } = await supabase
    .from('user_profiles')
    .select('settings, display_name, avatar_url')
    .eq('user_id', user.id)
    .maybeSingle();
  if (error) throw error;
  return data;
}

export async function saveCloudProfile(user, settings) {
  if (!user) return;
  const meta = user.user_metadata || {};
  const payload = {
    user_id: user.id,
    email: user.email || '',
    display_name: meta.full_name || meta.name || user.email?.split('@')[0] || 'User',
    avatar_url: meta.avatar_url || meta.picture || '',
    settings,
    updated_at: new Date().toISOString(),
  };
  await supabase.from('user_profiles').upsert(payload, { onConflict: 'user_id' });
}

export async function loadCloudFavorites(userId) {
  if (!userId) return [];
  const { data, error } = await supabase
    .from('user_favorites')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function addCloudFavorite(userId, { title, kind = 'folder', path, notes = '' }) {
  const { data, error } = await supabase
    .from('user_favorites')
    .insert({ user_id: userId, title, kind, path, notes })
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function removeCloudFavorite(id) {
  const { error } = await supabase.from('user_favorites').delete().eq('id', id);
  if (error) throw error;
}

export async function loadCloudHistory(userId) {
  if (!userId) return [];
  const { data, error } = await supabase
    .from('user_export_history')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(100);
  if (error) throw error;
  return (data || []).map((row) => ({
    id: row.id,
    name: row.file_name,
    outputPath: row.output_path,
    srtPath: row.srt_path,
    targetLang: row.target_lang,
    segmentsCount: row.segments_count,
    timestamp: new Date(row.created_at).toLocaleString(),
  }));
}

export async function saveCloudHistory(userId, entry) {
  if (!userId) return null;
  const { data } = await supabase
    .from('user_export_history')
    .insert({
      user_id: userId,
      file_name: entry.name || 'dubbed.mp4',
      output_path: entry.outputPath || '',
      srt_path: entry.srtPath || '',
      target_lang: entry.targetLang || 'km',
      segments_count: entry.segmentsCount || 0,
    })
    .select('id')
    .single();
  return data?.id || null;
}

export async function deleteCloudHistoryItems(userId, ids) {
  if (!userId || !ids?.length) return;
  const cloudIds = ids.filter((id) => id && !String(id).startsWith('local_'));
  if (!cloudIds.length) return;
  await supabase.from('user_export_history').delete().eq('user_id', userId).in('id', cloudIds);
}

export async function clearAllCloudHistory(userId) {
  if (!userId) return;
  await supabase.from('user_export_history').delete().eq('user_id', userId);
}
