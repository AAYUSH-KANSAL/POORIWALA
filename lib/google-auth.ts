import { supabase } from './supabase';
import Constants from 'expo-constants';
import { Platform, Alert } from 'react-native';

const webClientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;
const iosClientId = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID;

// Detect if we are running in Expo Go
const isExpoGo = Constants.appOwnership === 'expo';

// Only load and configure GoogleSignin if not in web, not in Expo Go, and credentials are provided
let isNativeGoogleAvailable = false;
let NativeGoogleSignin: any = null;

if (Platform.OS !== 'web' && !isExpoGo && webClientId) {
  try {
    // Dynamic import to prevent crash at startup in Expo Go
    const { GoogleSignin } = require('@react-native-google-signin/google-signin');
    GoogleSignin.configure({
      webClientId,
      iosClientId,
      offlineAccess: true,
    });
    NativeGoogleSignin = GoogleSignin;
    isNativeGoogleAvailable = true;
  } catch (e) {
    console.warn('[GoogleAuth] Native Google Sign-In load failed:', e);
  }
}

/**
 * Initiates Google Sign-in flow.
 * - If running in Expo Go or Web: Warns the user that Google Sign-in is only supported in native production builds.
 * - If running in a custom Dev Client or Production EAS build: Uses native Google Sign-In.
 */
export async function signInWithGoogle() {
  if (isExpoGo || Platform.OS === 'web' || !isNativeGoogleAvailable || !NativeGoogleSignin) {
    console.log('[GoogleAuth] Google Sign-In is not supported in Expo Go/Web.');
    
    if (Platform.OS !== 'web') {
      Alert.alert(
        'Google Sign-In Unavailable',
        'Google login is only supported in the production build of the app. Please use Email/Password to log in during development.',
        [{ text: 'OK' }]
      );
    }
    
    return {
      idToken: null,
      email: null,
      error: new Error('Google Sign-In is only available in the production build.'),
    };
  }

  // Use fully native Google Sign-In (EAS Dev Client / Production builds)
  try {
    await NativeGoogleSignin.hasPlayServices();
    const response = await NativeGoogleSignin.signIn();
    const idToken = response.data?.idToken;
    const email = response.data?.user?.email || null;

    if (!idToken) {
      throw new Error('Google Sign-In succeeded, but no ID Token was returned.');
    }

    return { idToken, email, error: null };
  } catch (error: any) {
    console.error('[GoogleAuth] Native login failed:', error);
    return { idToken: null, email: null, error };
  }
}
