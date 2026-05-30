import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ActivityIndicator,
  TouchableOpacity,
  Dimensions,
  StatusBar,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import * as Linking from 'expo-linking';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Colors, Radius, Spacing } from '../../lib/theme';
import { supabase } from '../../lib/supabase';
import { useAppStore } from '../../lib/store';
import { LinearGradient } from 'expo-linear-gradient';
import { activateUserSession } from '../../lib/auth-session';

const { width } = Dimensions.get('window');

// Safe string-based URL parameter parser to parse both query (?) and hash (#) parameters
const parseUrlParams = (urlStr: string) => {
  const params: Record<string, string> = {};
  if (!urlStr) return params;
  
  const separatorIndex = urlStr.indexOf('?');
  const hashIndex = urlStr.indexOf('#');
  
  let queryString = '';
  if (separatorIndex !== -1) {
    queryString = urlStr.substring(separatorIndex + 1);
  } else if (hashIndex !== -1) {
    queryString = urlStr.substring(hashIndex + 1);
  }
  
  if (!queryString) return params;
  
  const pairs = queryString.split('&');
  for (const pair of pairs) {
    const [key, value] = pair.split('=');
    if (key) {
      params[decodeURIComponent(key)] = value ? decodeURIComponent(value) : '';
    }
  }
  return params;
};

export default function AuthCallback() {
  const router = useRouter();
  const setProfile = useAppStore((s) => s.setProfile);
  const setSession = useAppStore((s) => s.setSession);
  const setAuthInitialized = useAppStore((s) => s.setAuthInitialized);

  const [loading, setLoading] = useState(true);
  const [statusText, setStatusText] = useState('Verifying your session...');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const url = Linking.useURL();

  const handleSessionHydration = async (session: any) => {
    if (!session || !session.user) {
      throw new Error('Invalid session payload received.');
    }

    useAppStore.setState({ isPerformingLogin: true });

    try {
      const newToken = `${session.user.id}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      await activateUserSession(session.user.id, newToken);
      await AsyncStorage.setItem('pooriwala_session_token', newToken);

      // Fetch profile
      let profileData = null;
      for (let i = 0; i < 5; i++) {
        try {
          const { data: pData } = await supabase
            .from('profiles')
            .select('*')
            .eq('id', session.user.id)
            .single();
          if (pData) {
            profileData = pData;
            break;
          }
        } catch (_) {}
        await new Promise((res) => setTimeout(res, 500));
      }

      if (profileData) {
        await AsyncStorage.setItem('pooriwala_cached_profile', JSON.stringify(profileData));
      }

      useAppStore.setState({
        session: session,
        profile: profileData || null,
        authInitialized: true,
        isPerformingLogin: false
      });

      if (profileData?.role === 'admin') {
        router.replace('/admin');
      } else {
        router.replace('/(tabs)');
      }
    } catch (err) {
      useAppStore.setState({ isPerformingLogin: false });
      throw err;
    }
  };

  useEffect(() => {
    let active = true;

    const processCallback = async (urlStr: string | null) => {
      if (!urlStr) return;

      const parsed = Linking.parse(urlStr);
      const queryParamsClean: Record<string, string> = {};
      if (parsed.queryParams) {
        Object.entries(parsed.queryParams).forEach(([key, val]) => {
          if (val) {
            queryParamsClean[key] = Array.isArray(val) ? val[0] : val;
          }
        });
      }

      const parsedParams = {
        ...parseUrlParams(urlStr),
        ...queryParamsClean,
      };

      const hasAuthData = 
        parsedParams.code || 
        parsedParams.access_token || 
        parsedParams.refresh_token || 
        parsedParams.error ||
        parsedParams.error_description;

      // Refined check: Only process URLs containing active auth data
      if (!hasAuthData) {
        console.log('[AuthCallback] No auth data found in URL, ignoring processing:', urlStr);
        // Fallback to check if a session is already active in Supabase client
        const { data: { session } } = await supabase.auth.getSession();
        if (session) {
          await handleSessionHydration(session);
        }
        return;
      }

      console.log('[AuthCallback] Processing incoming URL:', urlStr);

      try {
        if (parsedParams.error_description || parsedParams.error) {
          throw new Error(parsedParams.error_description || parsedParams.error || 'Verification failed.');
        }

        // Case 1: PKCE flow (auth code in query parameters)
        const code = parsedParams.code;
        if (code) {
          if (active) setStatusText('Exchanging authorization code...');
          const { data, error } = await supabase.auth.exchangeCodeForSession(code);
          if (error) throw error;
          if (data.session) {
            await handleSessionHydration(data.session);
            return;
          }
        }

        // Case 2: Implicit Grant flow (tokens in hash/fragment)
        const accessToken = parsedParams.access_token;
        const refreshToken = parsedParams.refresh_token;
        if (accessToken && refreshToken) {
          if (active) setStatusText('Verifying security tokens...');
          const { data, error } = await supabase.auth.setSession({
            access_token: accessToken,
            refresh_token: refreshToken,
          });
          if (error) throw error;
          if (data.session) {
            await handleSessionHydration(data.session);
            return;
          }
        }

        // Case 3: Fallback check if the session is already restored automatically
        const { data: { session } } = await supabase.auth.getSession();
        if (session) {
          await handleSessionHydration(session);
          return;
        }

        throw new Error('No authentication code or security token found in the confirmation link.');
      } catch (err: any) {
        console.error('[AuthCallback] Error processing verification:', err);
        if (active) {
          setErrorMsg(err.message || 'An error occurred during verification.');
          setLoading(false);
        }
      }
    };

    const run = async () => {
      const initialUrl = await Linking.getInitialURL();
      if (initialUrl && active) {
        await processCallback(initialUrl);
      } else if (url && active) {
        await processCallback(url);
      } else {
        // If no link is available yet, check active session immediately
        try {
          const { data: { session } } = await supabase.auth.getSession();
          if (session && active) {
            await handleSessionHydration(session);
            return;
          }
        } catch (e) {
          console.warn('[AuthCallback] Immediate session check failed:', e);
        }

        // Wait a short moment to let background auth process
        setTimeout(async () => {
          if (!active) return;
          try {
            const { data: { session } } = await supabase.auth.getSession();
            if (session) {
              await handleSessionHydration(session);
            } else {
              setErrorMsg('Waiting for verification details...');
              setLoading(false);
            }
          } catch (e) {
            setErrorMsg('Failed to establish verification session.');
            setLoading(false);
          }
        }, 1500);
      }
    };

    run();

    return () => {
      active = false;
    };
  }, [url]);

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor={Colors.background} />
      
      {/* Decorative gradient */}
      <LinearGradient
        colors={['rgba(255, 107, 53, 0.08)', 'rgba(255, 248, 245, 0)']}
        style={styles.gradientDecor}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
      />

      <View style={styles.content}>
        {/* App Logo */}
        <View style={styles.logoRow}>
          <Text style={styles.logoIcon}>🫓</Text>
          <Text style={styles.logoText}>PooriWala</Text>
        </View>

        {loading ? (
          <View style={styles.loadingBox}>
            <View style={styles.spinnerContainer}>
              <ActivityIndicator size="large" color={Colors.primary} />
            </View>
            <Text style={styles.statusTitle}>Verifying Account</Text>
            <Text style={styles.statusSubtitle}>{statusText}</Text>
          </View>
        ) : (
          <View style={styles.errorBox}>
            <View style={styles.errorIconContainer}>
              <Text style={styles.errorIcon}>⚠️</Text>
            </View>
            <Text style={styles.errorTitle}>Verification Issue</Text>
            <Text style={styles.errorSubtitle}>
              {errorMsg || 'We were unable to verify your link. It might be expired or already used.'}
            </Text>

            <TouchableOpacity
              style={styles.actionButton}
              activeOpacity={0.9}
              onPress={() => router.replace('/welcome')}
            >
              <Text style={styles.actionButtonText}>Back to Welcome Screen</Text>
            </TouchableOpacity>
          </View>
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  gradientDecor: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 250,
    zIndex: -1,
  },
  content: {
    flex: 1,
    paddingHorizontal: Spacing.xl,
    justifyContent: 'center',
    alignItems: 'center',
  },
  logoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: Spacing.xxxxl,
  },
  logoIcon: {
    fontSize: 32,
    marginRight: Spacing.sm,
  },
  logoText: {
    fontSize: 28,
    fontWeight: '900',
    color: Colors.primary,
    letterSpacing: -0.5,
  },
  loadingBox: {
    alignItems: 'center',
    width: '100%',
    paddingHorizontal: Spacing.xl,
  },
  spinnerContainer: {
    width: 80,
    height: 80,
    borderRadius: Radius.xl,
    backgroundColor: Colors.white,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: Spacing.xl,
    shadowColor: Colors.primary,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.12,
    shadowRadius: 12,
    elevation: 3,
  },
  statusTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: Colors.primaryDark,
    marginBottom: Spacing.sm,
  },
  statusSubtitle: {
    fontSize: 15,
    color: Colors.onSurfaceVariant,
    textAlign: 'center',
    lineHeight: 22,
  },
  errorBox: {
    alignItems: 'center',
    width: '100%',
    backgroundColor: Colors.white,
    borderRadius: Radius.xl,
    padding: Spacing.xxl,
    borderWidth: 1,
    borderColor: Colors.surfaceContainer,
    shadowColor: Colors.black,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.06,
    shadowRadius: 16,
    elevation: 4,
  },
  errorIconContainer: {
    width: 70,
    height: 70,
    borderRadius: 35,
    backgroundColor: Colors.errorContainer,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: Spacing.xl,
  },
  errorIcon: {
    fontSize: 32,
  },
  errorTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: Colors.error,
    marginBottom: Spacing.sm,
  },
  errorSubtitle: {
    fontSize: 14,
    color: Colors.onSurfaceVariant,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: Spacing.xxl,
  },
  actionButton: {
    width: '100%',
    height: 54,
    backgroundColor: Colors.primary,
    borderRadius: Radius.full,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: Colors.primary,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.2,
    shadowRadius: 12,
    elevation: 3,
  },
  actionButtonText: {
    color: Colors.white,
    fontSize: 16,
    fontWeight: '800',
  },
});
