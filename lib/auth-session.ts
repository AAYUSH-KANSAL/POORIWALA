import { Alert } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from './supabase';
import { useAppStore } from './store';

/**
 * Gets or generates a unique device ID for this physical device.
 */
export async function getOrCreateDeviceId(): Promise<string> {
  let deviceId = await AsyncStorage.getItem('pooriwala_device_id');
  if (!deviceId) {
    deviceId = `dev-${Math.random().toString(36).substring(2, 15)}-${Date.now()}`;
    await AsyncStorage.setItem('pooriwala_device_id', deviceId);
  }
  return deviceId;
}

/**
 * Queries the database via RPC to check if the user has an active session before authenticating.
 */
export async function checkActiveSessionBeforeLogin(
  email: string | null,
  phone: string | null
): Promise<{ hasActive: boolean; activeDevice: string; activeSessionToken: string | null }> {
  try {
    const { data, error } = await supabase.rpc('check_active_session_before_login', {
      p_email: email || null,
      p_phone: phone || null,
    });
    if (error) {
      console.error('[SessionCheck] RPC error:', error);
      return { hasActive: false, activeDevice: 'Unknown Device', activeSessionToken: null };
    }
    if (data && data.length > 0) {
      const result = data[0];
      return {
        hasActive: !!result.has_active,
        activeDevice: result.active_device || 'Unknown Device',
        activeSessionToken: result.active_session_token || null,
      };
    }
    return { hasActive: false, activeDevice: 'Unknown Device', activeSessionToken: null };
  } catch (err) {
    console.error('[SessionCheck] error:', err);
    return { hasActive: false, activeDevice: 'Unknown Device', activeSessionToken: null };
  }
}

/**
 * Revokes all active sessions for the user in the database.
 */
export async function revokeAllUserSessions(
  email: string | null,
  phone: string | null
): Promise<void> {
  try {
    const { error } = await supabase.rpc('revoke_all_user_sessions', {
      p_email: email || null,
      p_phone: phone || null,
    });
    if (error) {
      console.error('[SessionRevoke] RPC error:', error);
    }
  } catch (err) {
    console.error('[SessionRevoke] error:', err);
  }
}

/**
 * Inserts or updates the active session for the current device and invalidates other sessions.
 */
export async function activateUserSession(
  userId: string,
  sessionToken: string
): Promise<void> {
  try {
    const deviceId = await getOrCreateDeviceId();
    const { error } = await supabase.rpc('activate_user_session', {
      p_user_id: userId,
      p_device_id: deviceId,
      p_session_token: sessionToken,
    });
    if (error) {
      console.error('[SessionActivate] RPC error:', error);
      throw error;
    }
  } catch (err) {
    console.error('[SessionActivate] error:', err);
    throw err;
  }
}

/**
 * Handle user sign out cleanly.
 * Sets session_token to NULL in the database, invalidates local storage, and clears store.
 */
export async function handleLogout() {
  try {
    const { data: { session } } = await supabase.auth.getSession();
    const userId = session?.user?.id;
    
    if (userId) {
      // Invalidate the session_token in DB
      await supabase
        .from('profiles')
        .update({ session_token: null })
        .eq('id', userId);
        
      // Also update user_sessions to inactive
      await supabase
        .from('user_sessions')
        .update({ is_active: false })
        .eq('user_id', userId);
    }
  } catch (e) {
    console.warn('[Logout] Failed to clear DB session token:', e);
  } finally {
    // Clear storage
    await AsyncStorage.removeItem('pooriwala_session_token');
    await AsyncStorage.removeItem('pooriwala_cached_profile');
    
    // Sign out from Supabase
    await supabase.auth.signOut();
    
    // Reset global state
    useAppStore.setState({
      session: null,
      profile: null,
      authInitialized: true
    });
  }
}
