import React, { useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  Alert,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  StatusBar,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { Colors, Radius, Spacing } from '../lib/theme';
import { supabase } from '../lib/supabase';
import { signInWithGoogle } from '../lib/google-auth';
import {
  checkActiveSessionBeforeLogin,
  revokeAllUserSessions,
  activateUserSession,
} from '../lib/auth-session';
import * as Linking from 'expo-linking';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useAppStore } from '../lib/store';
import {
  validateFullName,
  validateEmail,
  validatePhone,
  validatePassword,
  sanitizeText,
} from '../lib/validation';

export default function SignupScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [focusedField, setFocusedField] = useState<string | null>(null);

  // Validation errors
  const [fullNameError, setFullNameError] = useState<string | null>(null);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  // Client-side bot protection states
  const [botHoneypot, setBotHoneypot] = useState('');
  const [mountTime] = useState(Date.now());

  // Live input handlers
  const handleFullNameChange = (val: string) => {
    setFullName(val);
    if (fullNameError) {
      const res = validateFullName(val);
      setFullNameError(res.isValid ? null : res.error || null);
    }
  };

  const handleEmailChange = (val: string) => {
    setEmail(val);
    if (emailError) {
      const res = validateEmail(val);
      setEmailError(res.isValid ? null : res.error || null);
    }
  };

  const handlePhoneChange = (val: string) => {
    setPhone(val);
    if (phoneError) {
      const res = validatePhone(val);
      setPhoneError(res.isValid ? null : res.error || null);
    }
  };

  const handlePasswordChange = (val: string) => {
    setPassword(val);
    if (passwordError) {
      const res = validatePassword(val);
      setPasswordError(res.isValid ? null : res.error || null);
    }
  };

  // Blur validation handlers
  const handleFullNameBlur = () => {
    setFocusedField(null);
    const res = validateFullName(fullName);
    setFullNameError(res.isValid ? null : res.error || null);
  };

  const handleEmailBlur = () => {
    setFocusedField(null);
    const res = validateEmail(email);
    setEmailError(res.isValid ? null : res.error || null);
  };

  const handlePhoneBlur = () => {
    setFocusedField(null);
    const res = validatePhone(phone);
    setPhoneError(res.isValid ? null : res.error || null);
  };

  const handlePasswordBlur = () => {
    setFocusedField(null);
    const res = validatePassword(password);
    setPasswordError(res.isValid ? null : res.error || null);
  };

  const handleSignup = async () => {
    // 1. Bot check
    if (botHoneypot) {
      Alert.alert('Error', 'Suspicious activity detected.');
      return;
    }
    if (Date.now() - mountTime < 1500) {
      Alert.alert('Error', 'Please fill out the form naturally.');
      return;
    }

    // 2. Sanitize inputs
    const sanitizedName = sanitizeText(fullName);
    const sanitizedEmail = email.trim().toLowerCase();
    const sanitizedPhone = phone.replace(/\D/g, '');

    // 3. Validation
    const nameVal = validateFullName(sanitizedName);
    const emailVal = validateEmail(sanitizedEmail);
    const phoneVal = validatePhone(phone); // check original phone text or sanitized
    const passVal = validatePassword(password);

    setFullNameError(nameVal.isValid ? null : nameVal.error || null);
    setEmailError(emailVal.isValid ? null : emailVal.error || null);
    setPhoneError(phoneVal.isValid ? null : phoneVal.error || null);
    setPasswordError(passVal.isValid ? null : passVal.error || null);

    if (!nameVal.isValid || !emailVal.isValid || !phoneVal.isValid || !passVal.isValid) {
      return;
    }

    if (!termsAccepted) {
      Alert.alert(
        'Terms & Conditions',
        'Please agree to the Terms & Conditions and Privacy Policy to create an account.'
      );
      return;
    }

    setLoading(true);
    try {
      // Check if email or mobile number already exists
      const { data: existCheck, error: checkError } = await supabase.rpc('check_user_exists', {
        p_email: sanitizedEmail,
        p_phone: sanitizedPhone,
      });

      if (checkError) {
        console.error('[Signup] check_user_exists error:', checkError);
      } else {
        const result = existCheck?.[0];
        if (result) {
          let hasError = false;
          if (result.email_exists) {
            setEmailError('Email already registered');
            hasError = true;
          }
          if (result.phone_exists) {
            setPhoneError('Mobile number already in use');
            hasError = true;
          }
          if (hasError) {
            setLoading(false);
            return;
          }
        }
      }

      const redirectTo = Linking.createURL('auth-callback');
      console.log('[Signup] Using email confirmation redirect URL:', redirectTo);

      const { data, error } = await supabase.auth.signUp({
        email: sanitizedEmail,
        password,
        options: {
          data: { full_name: sanitizedName, phone: sanitizedPhone },
          emailRedirectTo: redirectTo,
        },
      });
      if (error) throw error;

      if (data?.session) {
        if (data.user) {
          const newToken = `${data.user.id}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
          await activateUserSession(data.user.id, newToken);
          await AsyncStorage.setItem('pooriwala_session_token', newToken);

          let profileData = null;
          for (let i = 0; i < 5; i++) {
            try {
              const { data: pData } = await supabase
                .from('profiles')
                .select('*')
                .eq('id', data.user.id)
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
            session: data.session,
            profile: profileData || null,
            authInitialized: true,
            isPerformingLogin: false
          });

          Alert.alert(
            'Welcome to Pooriwala! 🎉',
            'Your account has been created successfully.',
            [{ text: 'Start Ordering', onPress: () => router.replace('/(tabs)') }]
          );
        }
      } else {
        // Verification email required
        Alert.alert(
          'Account Created! 🎉',
          'Verification link has been sent to your email. Please click it to confirm your account and log in automatically.',
          [{ text: 'OK', onPress: () => router.replace('/welcome') }]
        );
      }
    } catch (error: any) {
      Alert.alert('Signup Failed', error.message);
    }
    setLoading(false);
  };

  const handleGoogleLogin = async () => {
    setLoading(true);
    try {
      const { idToken, email, error } = await signInWithGoogle();
      if (error) {
        if (error.message && !error.message.includes('cancel') && !error.message.includes('canceled')) {
          Alert.alert('Google Sign-In Error', error.message);
        }
        setLoading(false);
        return;
      }

      if (!idToken || !email) {
        throw new Error('Google Sign-In succeeded, but missing email or ID token.');
      }

      // Block layout level validations
      useAppStore.setState({ isPerformingLogin: true });

      // Check session BEFORE Supabase authentication
      const { hasActive } = await checkActiveSessionBeforeLogin(email, null);

      if (hasActive) {
        const continueLogin = await useAppStore.getState().showSessionConflict();
        if (!continueLogin) {
          useAppStore.setState({ isPerformingLogin: false });
          setLoading(false);
          return;
        }

        // Revoke old sessions first
        await revokeAllUserSessions(email, null);
      }

      // Authenticate in Supabase
      const { data, error: authError } = await supabase.auth.signInWithIdToken({
        provider: 'google',
        token: idToken,
      });

      if (authError) {
        useAppStore.setState({ isPerformingLogin: false });
        throw authError;
      }

      if (data.user && data.session) {
        // Generate and activate session
        const newToken = `${data.user.id}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
        await activateUserSession(data.user.id, newToken);
        await AsyncStorage.setItem('pooriwala_session_token', newToken);

        // Fetch profile
        let profileData = null;
        for (let i = 0; i < 5; i++) {
          try {
            const { data: pData } = await supabase
              .from('profiles')
              .select('*')
              .eq('id', data.user.id)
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
          session: data.session,
          profile: profileData || null,
          authInitialized: true,
          isPerformingLogin: false
        });

        if (profileData?.role === 'admin') {
          router.replace('/admin');
        } else {
          router.replace('/(tabs)');
        }
      }
    } catch (err: any) {
      useAppStore.setState({ isPerformingLogin: false });
      Alert.alert('Google Sign-In Failed', err.message || 'An error occurred during authentication.');
    }
    setLoading(false);
  };

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <StatusBar barStyle="dark-content" backgroundColor={Colors.background} />

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1 }}
      >
        <ScrollView
          showsVerticalScrollIndicator={false}
          bounces={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[
            styles.scrollContent,
            { paddingBottom: Math.max(insets.bottom, 20) + 20 },
          ]}
        >
          {/* Back button */}
          <TouchableOpacity style={styles.backBtn} onPress={() => router.back()} activeOpacity={0.7}>
            <Text style={styles.backBtnText}>← Back</Text>
          </TouchableOpacity>

          {/* Decorative gradient header */}
          <LinearGradient
            colors={['rgba(255, 107, 53, 0.08)', 'rgba(255, 248, 245, 0)']}
            style={styles.gradientDecor}
            start={{ x: 0.5, y: 0 }}
            end={{ x: 0.5, y: 1 }}
          />

          {/* Logo */}
          <View style={styles.logoRow}>
            <Text style={styles.logoIcon}>🫓</Text>
            <Text style={styles.logoText}>PooriWala</Text>
          </View>

          {/* Header */}
          <View style={styles.header}>
            <Text style={styles.title}>Create Account</Text>
            <Text style={styles.subtitle}>
              Join the PooriWala family and enjoy authentic{'\n'}homestyle food delivered to you.
            </Text>
          </View>

          {/* Honeypot field (hidden from real users but visible to bots/autofill) */}
          <TextInput
            style={{ position: 'absolute', width: 0, height: 0, opacity: 0 }}
            value={botHoneypot}
            onChangeText={setBotHoneypot}
            tabIndex={-1}
            autoComplete="off"
          />

          {/* Full Name */}
          <Text style={styles.inputLabel}>Full Name</Text>
          <View
            style={[
              styles.inputContainer,
              focusedField === 'fullName' && styles.inputContainerFocused,
              fullNameError ? styles.inputContainerError : null,
              fullNameError ? { marginBottom: Spacing.sm } : null,
            ]}
          >
            <Text style={styles.inputIcon}>👤</Text>
            <TextInput
              style={styles.textInput}
              placeholder="Rahul Sharma"
              placeholderTextColor={Colors.outline}
              value={fullName}
              onChangeText={handleFullNameChange}
              onFocus={() => setFocusedField('fullName')}
              onBlur={handleFullNameBlur}
            />
          </View>
          {fullNameError ? (
            <Text style={styles.errorText}>{fullNameError}</Text>
          ) : (
            <Text style={styles.hintText}>At least 2 characters. Only letters, spaces, hyphens, and apostrophes.</Text>
          )}

          {/* Email Address */}
          <Text style={styles.inputLabel}>Email Address</Text>
          <View
            style={[
              styles.inputContainer,
              focusedField === 'email' && styles.inputContainerFocused,
              emailError ? styles.inputContainerError : null,
              emailError ? { marginBottom: Spacing.sm } : null,
            ]}
          >
            <Text style={styles.inputIcon}>✉️</Text>
            <TextInput
              style={styles.textInput}
              placeholder="rahul@example.com"
              placeholderTextColor={Colors.outline}
              value={email}
              onChangeText={handleEmailChange}
              keyboardType="email-address"
              autoCapitalize="none"
              onFocus={() => setFocusedField('email')}
              onBlur={handleEmailBlur}
            />
          </View>
          {emailError ? (
            <Text style={styles.errorText}>{emailError}</Text>
          ) : (
            <Text style={styles.hintText}>Must be a valid email address (e.g., name@domain.com).</Text>
          )}

          {/* Mobile Number */}
          <Text style={styles.inputLabel}>Mobile Number</Text>
          <View
            style={[
              styles.inputContainer,
              focusedField === 'phone' && styles.inputContainerFocused,
              phoneError ? styles.inputContainerError : null,
              phoneError ? { marginBottom: Spacing.sm } : null,
            ]}
          >
            <Text style={styles.inputIcon}>📞</Text>
            <TextInput
              style={styles.textInput}
              placeholder="+91 98765 43210"
              placeholderTextColor={Colors.outline}
              value={phone}
              onChangeText={handlePhoneChange}
              keyboardType="phone-pad"
              onFocus={() => setFocusedField('phone')}
              onBlur={handlePhoneBlur}
            />
          </View>
          {phoneError ? (
            <Text style={styles.errorText}>{phoneError}</Text>
          ) : (
            <Text style={styles.hintText}>Must be a valid 10-digit mobile number.</Text>
          )}

          {/* Password */}
          <Text style={styles.inputLabel}>Password</Text>
          <View
            style={[
              styles.inputContainer,
              focusedField === 'password' && styles.inputContainerFocused,
              passwordError ? styles.inputContainerError : null,
              passwordError ? { marginBottom: Spacing.sm } : null,
            ]}
          >
            <Text style={styles.inputIcon}>🔒</Text>
            <TextInput
              style={styles.textInput}
              placeholder="••••••••"
              placeholderTextColor={Colors.outline}
              value={password}
              onChangeText={handlePasswordChange}
              secureTextEntry={!showPassword}
              onFocus={() => setFocusedField('password')}
              onBlur={handlePasswordBlur}
            />
            <TouchableOpacity
              style={styles.passwordToggleBtn}
              onPress={() => setShowPassword(!showPassword)}
              activeOpacity={0.8}
            >
              <Text style={styles.passwordToggleText}>
                {showPassword ? '👁️' : '🙈'}
              </Text>
            </TouchableOpacity>
          </View>
          {passwordError ? (
            <Text style={styles.errorText}>{passwordError}</Text>
          ) : null}

          {/* Password Requirements Checklist */}
          <View style={styles.requirementsContainer}>
            <Text style={styles.requirementsTitle}>Password Requirements:</Text>
            <View style={styles.requirementRow}>
              <Text style={[styles.requirementDot, password.length >= 8 ? styles.requirementDotSuccess : styles.requirementDotFail]}>
                {password.length >= 8 ? '✓' : '•'}
              </Text>
              <Text style={[styles.requirementText, password.length >= 8 ? styles.requirementTextSuccess : styles.requirementTextFail]}>
                At least 8 characters
              </Text>
            </View>
            <View style={styles.requirementRow}>
              <Text style={[styles.requirementDot, /[A-Z]/.test(password) ? styles.requirementDotSuccess : styles.requirementDotFail]}>
                {/[A-Z]/.test(password) ? '✓' : '•'}
              </Text>
              <Text style={[styles.requirementText, /[A-Z]/.test(password) ? styles.requirementTextSuccess : styles.requirementTextFail]}>
                At least one uppercase letter (A-Z)
              </Text>
            </View>
            <View style={styles.requirementRow}>
              <Text style={[styles.requirementDot, /[a-z]/.test(password) ? styles.requirementDotSuccess : styles.requirementDotFail]}>
                {/[a-z]/.test(password) ? '✓' : '•'}
              </Text>
              <Text style={[styles.requirementText, /[a-z]/.test(password) ? styles.requirementTextSuccess : styles.requirementTextFail]}>
                At least one lowercase letter (a-z)
              </Text>
            </View>
            <View style={styles.requirementRow}>
              <Text style={[styles.requirementDot, /[0-9]/.test(password) ? styles.requirementDotSuccess : styles.requirementDotFail]}>
                {/[0-9]/.test(password) ? '✓' : '•'}
              </Text>
              <Text style={[styles.requirementText, /[0-9]/.test(password) ? styles.requirementTextSuccess : styles.requirementTextFail]}>
                At least one number (0-9)
              </Text>
            </View>
            <View style={styles.requirementRow}>
              <Text style={[styles.requirementDot, /[^A-Za-z0-9]/.test(password) ? styles.requirementDotSuccess : styles.requirementDotFail]}>
                {/[^A-Za-z0-9]/.test(password) ? '✓' : '•'}
              </Text>
              <Text style={[styles.requirementText, /[^A-Za-z0-9]/.test(password) ? styles.requirementTextSuccess : styles.requirementTextFail]}>
                At least one special character
              </Text>
            </View>
          </View>

          {/* Terms & Conditions */}
          <View style={styles.tcRow}>
            <TouchableOpacity
              style={[styles.tcCheckbox, termsAccepted && styles.tcCheckboxSelected]}
              onPress={() => setTermsAccepted(!termsAccepted)}
              activeOpacity={0.8}
            >
              {termsAccepted && <Text style={styles.tcCheckboxIcon}>✓</Text>}
            </TouchableOpacity>
            <Text style={styles.tcText}>
              I agree to the{' '}
              <Text style={styles.linkText}>Terms & Conditions</Text> and{' '}
              <Text style={styles.linkText}>Privacy Policy</Text>.
            </Text>
          </View>

          {/* Submit Button */}
          <TouchableOpacity
            style={[styles.submitBtn, loading && styles.submitBtnDisabled]}
            onPress={handleSignup}
            disabled={loading}
            activeOpacity={0.9}
          >
            {loading ? (
              <ActivityIndicator color={Colors.white} />
            ) : (
              <Text style={styles.submitBtnText}>Create Account</Text>
            )}
          </TouchableOpacity>

          {/* Divider */}
          <View style={styles.dividerRow}>
            <View style={styles.dividerLine} />
            <Text style={styles.dividerText}>Or continue with</Text>
            <View style={styles.dividerLine} />
          </View>

          {/* Social Logins */}
          <View style={styles.socialRow}>
            <TouchableOpacity
              style={styles.socialBtn}
              activeOpacity={0.8}
              onPress={handleGoogleLogin}
              disabled={loading}
            >
              <Text style={styles.socialIcon}>🌐</Text>
              <Text style={styles.socialBtnText}>Google</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.socialBtn}
              activeOpacity={0.8}
              onPress={() =>
                Alert.alert(
                  'Apple Login',
                  'Apple ID authentication will be available in the production build.'
                )
              }
            >
              <Text style={styles.socialIcon}>🍎</Text>
              <Text style={styles.socialBtnText}>Apple</Text>
            </TouchableOpacity>
          </View>

          {/* Switch to login */}
          <TouchableOpacity
            style={styles.switchLink}
            onPress={() => router.replace('/welcome?openAuth=true')}
          >
            <Text style={styles.switchLinkText}>
              Already have an account?{' '}
              <Text style={styles.linkText}>Log In</Text>
            </Text>
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  scrollContent: {
    paddingHorizontal: Spacing.xl,
    paddingTop: Spacing.md,
  },
  backBtn: {
    alignSelf: 'flex-start',
    paddingVertical: Spacing.sm,
    paddingRight: Spacing.md,
    marginBottom: Spacing.sm,
  },
  backBtnText: {
    fontSize: 15,
    fontWeight: '700',
    color: Colors.primary,
  },
  gradientDecor: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 200,
    zIndex: -1,
  },
  logoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.lg,
  },
  logoIcon: {
    fontSize: 28,
    marginRight: 6,
  },
  logoText: {
    fontSize: 24,
    fontWeight: '900',
    color: Colors.primary,
    letterSpacing: -0.5,
  },
  header: {
    width: '100%',
    alignItems: 'center',
    marginBottom: Spacing.xl,
  },
  title: {
    fontSize: 26,
    fontWeight: '900',
    color: Colors.primaryDark,
    marginBottom: 4,
  },
  subtitle: {
    fontSize: 14,
    color: Colors.onSurfaceVariant,
    lineHeight: 20,
    textAlign: 'center',
  },
  inputLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.onSurface,
    marginBottom: 6,
    paddingLeft: 4,
  },
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '100%',
    height: 56,
    backgroundColor: Colors.white,
    borderWidth: 1,
    borderColor: Colors.surfaceContainerHighest,
    borderRadius: 20,
    paddingHorizontal: Spacing.md,
    marginBottom: Spacing.lg,
    shadowColor: Colors.primary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 10,
    elevation: 2,
  },
  inputContainerFocused: {
    borderColor: Colors.primary,
    borderWidth: 1.5,
  },
  inputIcon: {
    fontSize: 18,
    marginRight: 10,
    color: Colors.onSurfaceVariant,
  },
  textInput: {
    flex: 1,
    fontSize: 15,
    color: Colors.onBackground,
    height: '100%',
    padding: 0,
  },
  passwordToggleBtn: {
    padding: 6,
  },
  passwordToggleText: {
    fontSize: 16,
  },
  tcRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    width: '100%',
    marginBottom: Spacing.lg,
    paddingHorizontal: 4,
  },
  tcCheckbox: {
    width: 20,
    height: 20,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: Colors.outlineVariant,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
    marginTop: 2,
  },
  tcCheckboxSelected: {
    backgroundColor: Colors.primary,
    borderColor: Colors.primary,
  },
  tcCheckboxIcon: {
    color: Colors.white,
    fontSize: 12,
    fontWeight: 'bold',
  },
  tcText: {
    flex: 1,
    fontSize: 12,
    color: Colors.onSurfaceVariant,
    lineHeight: 18,
  },
  linkText: {
    color: Colors.primary,
    fontWeight: '700',
  },
  submitBtn: {
    width: '100%',
    height: 56,
    backgroundColor: Colors.primary,
    borderRadius: 28,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: Colors.primaryDark,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.25,
    shadowRadius: 16,
    elevation: 5,
    marginTop: Spacing.xs,
    marginBottom: Spacing.lg,
  },
  submitBtnDisabled: {
    opacity: 0.7,
  },
  submitBtnText: {
    color: Colors.white,
    fontSize: 16,
    fontWeight: '800',
  },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '100%',
    marginVertical: Spacing.sm,
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: Colors.surfaceContainerHighest,
  },
  dividerText: {
    fontSize: 12,
    color: Colors.onSurfaceVariant,
    paddingHorizontal: Spacing.md,
  },
  socialRow: {
    flexDirection: 'row',
    gap: Spacing.md,
    width: '100%',
    marginVertical: Spacing.md,
  },
  socialBtn: {
    flex: 1,
    height: 48,
    borderRadius: 16,
    backgroundColor: Colors.white,
    borderWidth: 1,
    borderColor: Colors.surfaceContainerHighest,
    justifyContent: 'center',
    alignItems: 'center',
    flexDirection: 'row',
    gap: Spacing.sm,
    shadowColor: Colors.black,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 6,
    elevation: 1,
  },
  socialIcon: {
    fontSize: 16,
  },
  socialBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: Colors.onSurface,
  },
  switchLink: {
    width: '100%',
    alignItems: 'center',
    paddingVertical: Spacing.md,
  },
  switchLinkText: {
    fontSize: 14,
    color: Colors.onSurfaceVariant,
  },
  inputContainerError: {
    borderColor: Colors.error,
    borderWidth: 1.5,
  },
  errorText: {
    color: Colors.error,
    fontSize: 12,
    fontWeight: '600',
    marginTop: -Spacing.md + 2,
    marginBottom: Spacing.md,
    paddingLeft: Spacing.sm,
  },
  requirementsContainer: {
    width: '100%',
    backgroundColor: '#F5ECE7',
    borderRadius: 12,
    padding: Spacing.md,
    marginBottom: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.surfaceContainerHighest,
  },
  requirementsTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.onSurface,
    marginBottom: Spacing.xs,
  },
  requirementRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: 2,
  },
  requirementDot: {
    fontSize: 14,
    marginRight: Spacing.xs,
    width: 14,
    textAlign: 'center',
  },
  requirementDotSuccess: {
    color: Colors.success,
    fontWeight: 'bold',
  },
  requirementDotFail: {
    color: Colors.outline,
  },
  requirementText: {
    fontSize: 12,
  },
  requirementTextSuccess: {
    color: Colors.onSurfaceVariant,
  },
  requirementTextFail: {
    color: Colors.outline,
  },
  hintText: {
    color: Colors.outline,
    fontSize: 11,
    marginTop: -Spacing.sm + 2,
    marginBottom: Spacing.sm,
    paddingLeft: Spacing.sm,
    opacity: 0.85,
  },
});
