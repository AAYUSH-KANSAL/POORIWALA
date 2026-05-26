import React, { useEffect, useRef } from 'react';
import { Alert } from 'react-native';
import { Stack, useRouter, useSegments, useRootNavigationState } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Colors } from '../lib/theme';
import { useAppStore } from '../lib/store';
import { supabase } from '../lib/supabase';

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
      if (segs[0] !== 'welcome' && segs[0] !== 'signup' && segs[0] !== 'auth-callback') {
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
  const validateSessionToken = async (userId: string) => {
    try {
      const localToken = await AsyncStorage.getItem('pooriwala_session_token');
      if (!localToken) return; // first login on this device — no token yet, fine

      const { data } = await supabase
        .from('profiles')
        .select('session_token')
        .eq('id', userId)
        .single();

      if (data && data.session_token && data.session_token !== localToken) {
        // Another device has logged in — kick this session out
        await AsyncStorage.removeItem('pooriwala_session_token');
        await supabase.auth.signOut();
        Alert.alert(
          'Session Expired',
          'Your account was signed in on another device. You have been logged out for security.',
          [{ text: 'OK' }]
        );
      }
    } catch (e) {
      console.error('[SessionValidator] error:', e);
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
            await AsyncStorage.removeItem('pooriwala_session_token');
            await supabase.auth.signOut();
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

  const fetchProfile = async (userId: string) => {
    if (lastFetchedUserId.current === userId) return;
    lastFetchedUserId.current = userId;
    try {
      const { data } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', userId)
        .single();
      if (data) {
        setProfile(data);
        await AsyncStorage.setItem('pooriwala_cached_profile', JSON.stringify(data));
      }
    } catch (e) {
      console.error('[RootLayout] fetchProfile error:', e);
      lastFetchedUserId.current = null; // allow retry
    }
  };

  useEffect(() => {
    let isMounted = true;

    const initializeAuth = async () => {
      // 1. Try to load cached profile from storage
      try {
        const cachedVal = await AsyncStorage.getItem('pooriwala_cached_profile');
        if (cachedVal && isMounted) {
          const cached = JSON.parse(cachedVal);
          setProfile(cached);
        }
      } catch (e) {
        console.error('[RootLayout] Cached profile loading error:', e);
      }

      // 2. Hydrate session from Supabase
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (isMounted) {
          setSession(session);
        }
        
        if (session?.user) {
          await fetchProfile(session.user.id);
          await validateSessionToken(session.user.id);
          if (isMounted) {
            subscribeToSessionChanges(session.user.id);
          }
        } else {
          if (isMounted) {
            setProfile(null);
            await AsyncStorage.removeItem('pooriwala_cached_profile');
          }
        }
      } catch (e) {
        console.error('[RootLayout] Session initialization error:', e);
      } finally {
        if (isMounted) {
          setAuthInitialized(true);
        }
      }
    };

    initializeAuth();

    // Listen for auth state changes
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      async (_event, session) => {
        if (!isMounted) return;
        setSession(session);
        if (session?.user) {
          await fetchProfile(session.user.id);
          subscribeToSessionChanges(session.user.id);
        } else {
          setProfile(null);
          lastFetchedUserId.current = null;
          lastSubscribedUserId.current = null;
          await AsyncStorage.removeItem('pooriwala_cached_profile');
          if (sessionChannelRef.current) {
            supabase.removeChannel(sessionChannelRef.current);
            sessionChannelRef.current = null;
          }
        }
        setAuthInitialized(true);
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
          <Stack.Screen name="auth-callback" />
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
