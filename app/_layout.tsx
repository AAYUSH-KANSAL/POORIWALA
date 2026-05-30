import React, { useEffect, useRef } from 'react';
import { Alert } from 'react-native';
import { Stack, useRouter, useSegments, useRootNavigationState } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Colors } from '../lib/theme';
import { useAppStore } from '../lib/store';
import { supabase } from '../lib/supabase';
import { handleLogout } from '../lib/auth-session';
import SessionConflictModal from '../components/SessionConflictModal';

function NavigationGuard({ children }: { children: React.ReactNode }) {
  const session = useAppStore((s) => s.session);
  const profile = useAppStore((s) => s.profile);
  const authInitialized = useAppStore((s) => s.authInitialized);
  const router = useRouter();
  const segments = useSegments();
  const rootNavigationState = useRootNavigationState();

  useEffect(() => {
    if (!rootNavigationState?.key) return;
    if (!authInitialized) return;

    const inTabsGroup = segments[0] === '(tabs)';
    const inAdminGroup = segments[0] === 'admin';
    const segs = segments as any[];
    const isAtWelcome = segs.length === 0 || segs[0] === 'index' || segs[0] === 'welcome' || segs[0] === undefined;

    if (!session) {
      if (segs[0] !== 'welcome' && segs[0] !== 'signup' && segs[0] !== 'auth/callback') {
        setTimeout(() => router.replace('/welcome'), 0);
      }
    } else {
      if (profile) {
        if (profile.role === 'admin') {
          if (!inAdminGroup) {
            setTimeout(() => router.replace('/admin'), 0);
          }
        } else {
          if (inAdminGroup || isAtWelcome) {
            setTimeout(() => router.replace('/(tabs)'), 0);
          }
        }
      } else {
        if (isAtWelcome) {
          setTimeout(() => router.replace('/(tabs)'), 0);
        }
      }
    }
  }, [session, profile, authInitialized, segments, rootNavigationState]);

  return <>{children}</>;
}

export default function RootLayout() {
  const setSession = useAppStore((s) => s.setSession);
  const setProfile = useAppStore((s) => s.setProfile);
  const setAuthInitialized = useAppStore((s) => s.setAuthInitialized);
  const sessionChannelRef = useRef<any>(null);
  const lastFetchedUserId = useRef<string | null>(null);
  const lastSubscribedUserId = useRef<string | null>(null);

  // Validates the locally stored session token against the DB.
  // If another device has logged in, tokens won't match → force sign-out.
  const validateSessionToken = async (userId: string): Promise<boolean> => {
    try {
      const localToken = await AsyncStorage.getItem('pooriwala_session_token');

      const { data, error } = await supabase
        .from('profiles')
        .select('session_token')
        .eq('id', userId)
        .single();

      if (error) {
        console.error('[SessionValidator] Failed to fetch session token:', error);
        return true; // proceed transiently
      }

      const dbToken = data?.session_token;

      if (dbToken) {
        if (!localToken || dbToken !== localToken) {
          // Another device has logged in — kick this session out
          await handleLogout();
          Alert.alert(
            'Session Expired',
            'Your account was signed in on another device. You have been logged out for security.',
            [{ text: 'OK' }]
          );
          return false;
        }
      }
      return true;
    } catch (e) {
      console.error('[SessionValidator] error:', e);
      return true;
    }
  };

  const subscribeToSessionChanges = (userId: string) => {
    if (lastSubscribedUserId.current === userId) return;
    lastSubscribedUserId.current = userId;

    // Remove any previous realtime channel
    if (sessionChannelRef.current) {
      supabase.removeChannel(sessionChannelRef.current);
    }

    // Listen for session_token changes in realtime
    sessionChannelRef.current = supabase
      .channel(`profile-session-${userId}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'profiles',
          filter: `id=eq.${userId}`,
        },
        async (payload: any) => {
          const localToken = await AsyncStorage.getItem('pooriwala_session_token');
          const dbToken = payload.new?.session_token;
          if (dbToken && localToken && dbToken !== localToken) {
            await handleLogout();
            Alert.alert(
              'Session Expired',
              'Your account was signed in on another device. You have been logged out.',
              [{ text: 'OK' }]
            );
          }
        }
      )
      .subscribe();
  };

  const fetchProfile = async (userId: string, retries = 5, delayMs = 500): Promise<any> => {
    for (let i = 0; i < retries; i++) {
      try {
        const { data, error } = await supabase
          .from('profiles')
          .select('*')
          .eq('id', userId)
          .single();
        if (data) {
          return data;
        }
        if (error) throw error;
      } catch (e) {
        console.warn(`[RootLayout] fetchProfile attempt ${i + 1} failed:`, e);
        if (i < retries - 1) {
          await new Promise((res) => setTimeout(res, delayMs));
        }
      }
    }
    return null;
  };

  useEffect(() => {
    let isMounted = true;

    const initializeAuth = async () => {
      // 1. Try to load cached profile from storage
      let cachedProfile: any = null;
      try {
        const cachedVal = await AsyncStorage.getItem('pooriwala_cached_profile');
        if (cachedVal && isMounted) {
          cachedProfile = JSON.parse(cachedVal);
          setProfile(cachedProfile);
        }
      } catch (e) {
        console.error('[RootLayout] Cached profile loading error:', e);
      }

      // 2. Hydrate session from Supabase
      try {
        const isPerformingLogin = useAppStore.getState().isPerformingLogin;
        if (isPerformingLogin) {
          console.log('[RootLayout] Bypassing initializeAuth because isPerformingLogin is active');
          return;
        }

        const { data: { session } } = await supabase.auth.getSession();
        
        if (session?.user) {
          // Temporarily set session and cached profile if present
          if (isMounted) {
            useAppStore.setState({ session, profile: cachedProfile });
          }

          const isValid = await validateSessionToken(session.user.id);
          if (!isValid) return;
          
          const profileData = await fetchProfile(session.user.id);
          
          if (isMounted) {
            if (profileData) {
              await AsyncStorage.setItem('pooriwala_cached_profile', JSON.stringify(profileData));
            }
            useAppStore.setState({
              session,
              profile: profileData || cachedProfile || null,
              authInitialized: true
            });
            subscribeToSessionChanges(session.user.id);
          }
        } else {
          if (isMounted) {
            useAppStore.setState({
              session: null,
              profile: null,
              authInitialized: true
            });
            await AsyncStorage.removeItem('pooriwala_cached_profile');
          }
        }
      } catch (e) {
        console.error('[RootLayout] Session initialization error:', e);
        if (isMounted) {
          setAuthInitialized(true);
        }
      }
    };

    initializeAuth();

    // Listen for auth state changes
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      async (event, session) => {
        if (!isMounted) return;
        
        console.log(`[RootLayout] onAuthStateChange event: ${event}`);

        const isPerformingLogin = useAppStore.getState().isPerformingLogin;
        if (isPerformingLogin) {
          console.log('[RootLayout] Bypassing onAuthStateChange because isPerformingLogin is active');
          return;
        }

        if (session?.user) {
          const isValid = await validateSessionToken(session.user.id);
          if (!isValid) return;

          const profileData = await fetchProfile(session.user.id);
          
          if (isMounted) {
            if (profileData) {
              await AsyncStorage.setItem('pooriwala_cached_profile', JSON.stringify(profileData));
            }
            useAppStore.setState({
              session,
              profile: profileData || null,
              authInitialized: true
            });
            subscribeToSessionChanges(session.user.id);
          }
        } else {
          if (isMounted) {
            useAppStore.setState({
              session: null,
              profile: null,
              authInitialized: true
            });
            lastFetchedUserId.current = null;
            lastSubscribedUserId.current = null;
            await AsyncStorage.removeItem('pooriwala_cached_profile');
            if (sessionChannelRef.current) {
              supabase.removeChannel(sessionChannelRef.current);
              sessionChannelRef.current = null;
            }
          }
        }
      }
    );

    return () => {
      isMounted = false;
      subscription.unsubscribe();
      if (sessionChannelRef.current) {
        supabase.removeChannel(sessionChannelRef.current);
      }
    };
  }, []);

  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <SessionConflictModal />
      <NavigationGuard>
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: Colors.background },
            animation: 'slide_from_right',
          }}
        >
          <Stack.Screen name="index" />
          <Stack.Screen name="welcome" />
          <Stack.Screen name="signup" />
          <Stack.Screen name="auth/callback" />
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="cart" />
          <Stack.Screen name="checkout" />
          <Stack.Screen name="order-tracking" />
          <Stack.Screen name="admin" />
        </Stack>
      </NavigationGuard>
    </SafeAreaProvider>
  );
}
