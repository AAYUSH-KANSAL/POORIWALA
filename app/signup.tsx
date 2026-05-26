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
import * as Linking from 'expo-linking';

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

  const handleSignup = async () => {
    if (!fullName || !email || !phone || !password) {
      Alert.alert('Error', 'Please fill in all fields');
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
      const redirectTo = Linking.createURL('auth-callback');
      console.log('[Signup] Using email confirmation redirect URL:', redirectTo);

      const { error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: { full_name: fullName, phone },
          emailRedirectTo: redirectTo,
        },
      });
      if (error) throw error;
      Alert.alert(
        'Account Created! 🎉',
        'Verification link has been sent to your email. Please click it to confirm your account and log in automatically.',
        [{ text: 'OK', onPress: () => router.replace('/welcome') }]
      );
    } catch (error: any) {
      Alert.alert('Signup Failed', error.message);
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

          {/* Full Name */}
          <Text style={styles.inputLabel}>Full Name</Text>
          <View
            style={[
              styles.inputContainer,
              focusedField === 'fullName' && styles.inputContainerFocused,
            ]}
          >
            <Text style={styles.inputIcon}>👤</Text>
            <TextInput
              style={styles.textInput}
              placeholder="Rahul Sharma"
              placeholderTextColor={Colors.outline}
              value={fullName}
              onChangeText={setFullName}
              onFocus={() => setFocusedField('fullName')}
              onBlur={() => setFocusedField(null)}
            />
          </View>

          {/* Email Address */}
          <Text style={styles.inputLabel}>Email Address</Text>
          <View
            style={[
              styles.inputContainer,
              focusedField === 'email' && styles.inputContainerFocused,
            ]}
          >
            <Text style={styles.inputIcon}>✉️</Text>
            <TextInput
              style={styles.textInput}
              placeholder="rahul@example.com"
              placeholderTextColor={Colors.outline}
              value={email}
              onChangeText={setEmail}
              keyboardType="email-address"
              autoCapitalize="none"
              onFocus={() => setFocusedField('email')}
              onBlur={() => setFocusedField(null)}
            />
          </View>

          {/* Mobile Number */}
          <Text style={styles.inputLabel}>Mobile Number</Text>
          <View
            style={[
              styles.inputContainer,
              focusedField === 'phone' && styles.inputContainerFocused,
            ]}
          >
            <Text style={styles.inputIcon}>📞</Text>
            <TextInput
              style={styles.textInput}
              placeholder="+91 98765 43210"
              placeholderTextColor={Colors.outline}
              value={phone}
              onChangeText={setPhone}
              keyboardType="phone-pad"
              onFocus={() => setFocusedField('phone')}
              onBlur={() => setFocusedField(null)}
            />
          </View>

          {/* Password */}
          <Text style={styles.inputLabel}>Password</Text>
          <View
            style={[
              styles.inputContainer,
              focusedField === 'password' && styles.inputContainerFocused,
            ]}
          >
            <Text style={styles.inputIcon}>🔒</Text>
            <TextInput
              style={styles.textInput}
              placeholder="••••••••"
              placeholderTextColor={Colors.outline}
              value={password}
              onChangeText={setPassword}
              secureTextEntry={!showPassword}
              onFocus={() => setFocusedField('password')}
              onBlur={() => setFocusedField(null)}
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
              onPress={() =>
                Alert.alert(
                  'Google Login',
                  'Google authentication will be available in the production build.'
                )
              }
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
});
