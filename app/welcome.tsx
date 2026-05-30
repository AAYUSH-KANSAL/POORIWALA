import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  Image,
  Dimensions,
  StatusBar,
  TextInput,
  Alert,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter, useLocalSearchParams } from 'expo-router';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSpring,
  withTiming,
  runOnJS,
  withDelay,
} from 'react-native-reanimated';
import { Colors, Radius, Spacing, Fonts } from '../lib/theme';
import { useAppStore } from '../lib/store';
import { supabase } from '../lib/supabase';
import { signInWithGoogle } from '../lib/google-auth';
import {
  checkActiveSessionBeforeLogin,
  revokeAllUserSessions,
  activateUserSession,
} from '../lib/auth-session';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LinearGradient } from 'expo-linear-gradient';
import {
  validateEmail,
  validatePhone,
  isPhoneInput,
  sanitizeText,
} from '../lib/validation';

const { width, height } = Dimensions.get('window');
const isLargeScreen = width > 768;

export default function WelcomeScreen() {
  const session = useAppStore((s) => s.session);
  const profile = useAppStore((s) => s.profile);
  const setProfile = useAppStore((s) => s.setProfile);
  const setSession = useAppStore((s) => s.setSession);
  const router = useRouter();
  const { openAuth } = useLocalSearchParams<{ openAuth?: string }>();
  const insets = useSafeAreaInsets();

  // State variables for form
  const [panelVisible, setPanelVisible] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [loading, setLoading] = useState(false);
  const [focusedField, setFocusedField] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);

  // Validation errors
  const [emailError, setEmailError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  // Client-side bot protection states
  const [botHoneypot, setBotHoneypot] = useState('');
  const [panelOpenTime, setPanelOpenTime] = useState(0);

  // Live input handlers
  const handleEmailChange = (val: string) => {
    setEmail(val);
    if (emailError) {
      const res = validateEmail(val);
      setEmailError(res.isValid ? null : res.error || null);
    }
  };

  const handlePasswordChange = (val: string) => {
    setPassword(val);
    if (passwordError) {
      setPasswordError(val ? null : 'Password is required.');
    }
  };

  // Blur validation handlers
  const handleEmailBlur = () => {
    setFocusedField(null);
    const res = validateEmail(email);
    setEmailError(res.isValid ? null : res.error || null);
  };

  const handlePasswordBlur = () => {
    setFocusedField(null);
    setPasswordError(password ? null : 'Password is required.');
  };

  // Mount animations shared values
  const heroOpacity = useSharedValue(0);
  const heroTranslateY = useSharedValue(40);
  const imageScale = useSharedValue(0.9);
  const imageOpacity = useSharedValue(0);
  const cardsOpacity = useSharedValue(0);
  const cardsTranslateY = useSharedValue(50);

  // Panel animation shared values
  const panelY = useSharedValue(height);
  const backdropOpacity = useSharedValue(0);

  useEffect(() => {
    // Start welcome screen mount animations
    heroOpacity.value = withDelay(150, withTiming(1, { duration: 700 }));
    heroTranslateY.value = withDelay(150, withSpring(0, { damping: 14 }));
    imageScale.value = withDelay(300, withSpring(1, { damping: 12 }));
    imageOpacity.value = withDelay(300, withTiming(1, { duration: 900 }));
    cardsOpacity.value = withDelay(450, withTiming(1, { duration: 800 }));
    cardsTranslateY.value = withDelay(450, withSpring(0, { damping: 15 }));
  }, []);

  useEffect(() => {
    if (openAuth === 'true') {
      openAuthPanel('login');
    }
  }, [openAuth]);

  // Auth panel control
  const openAuthPanel = (mode: 'login' | 'signup' = 'login') => {
    setAuthMode(mode);
    setPanelVisible(true);
    setPanelOpenTime(Date.now());
    // Clear validation state on panel open
    setEmailError(null);
    setPasswordError(null);
    setBotHoneypot('');
    panelY.value = withSpring(0, {
      damping: 14,
      stiffness: 90,
      mass: 0.8,
    });
    backdropOpacity.value = withTiming(0.65, { duration: 300 });
  };

  const closeAuthPanel = () => {
    panelY.value = withSpring(height, {
      damping: 18,
      stiffness: 110,
    });
    backdropOpacity.value = withTiming(0, { duration: 250 });
    setTimeout(() => {
      setPanelVisible(false);
    }, 300);
  };

  const handleAuth = async () => {
    // 1. Bot check
    if (botHoneypot) {
      Alert.alert('Error', 'Suspicious activity detected.');
      return;
    }
    if (Date.now() - panelOpenTime < 1000) {
      Alert.alert('Error', 'Please fill out the form naturally.');
      return;
    }

    // 2. Sanitize and Validate
    const inputVal = email.trim();
    const isPhone = isPhoneInput(inputVal);
    const passwordOk = !!password;

    let sanitizedEmail = '';
    let sanitizedPhone = '';

    if (isPhone) {
      sanitizedPhone = inputVal.replace(/\D/g, '');
      const phoneVal = validatePhone(inputVal);
      setEmailError(phoneVal.isValid ? null : phoneVal.error || null);
      setPasswordError(passwordOk ? null : 'Password is required.');

      if (!phoneVal.isValid || !passwordOk) {
        return;
      }
    } else {
      sanitizedEmail = inputVal.toLowerCase();
      const emailVal = validateEmail(sanitizedEmail);
      setEmailError(emailVal.isValid ? null : emailVal.error || null);
      setPasswordError(passwordOk ? null : 'Password is required.');

      if (!emailVal.isValid || !passwordOk) {
        return;
      }
    }

    setLoading(true);
    try {
      if (authMode === 'signup') {
        const { data, error } = await supabase.auth.signUp({
          email: sanitizedEmail,
          password,
          options: {
            data: { full_name: fullName, phone: sanitizedPhone },
          },
        });
        if (error) throw error;
        closeAuthPanel();

        if (data?.session) {
          // Auto-logged in! Let's generate a session token & fetch the profile immediately
          if (data.user) {
            const newToken = `${data.user.id}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
            await activateUserSession(data.user.id, newToken);
            await AsyncStorage.setItem('pooriwala_session_token', newToken);

            // Fetch profile (trigger might have slight delay)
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
              useAppStore.setState({
                session: data.session,
                profile: profileData,
                authInitialized: true
              });
            } else {
              useAppStore.setState({
                session: data.session,
                profile: null,
                authInitialized: true
              });
            }
          }

          Alert.alert(
            'Welcome to Pooriwala! 🎉',
            'Your account has been created successfully.',
            [{ text: 'Start Ordering', onPress: () => router.replace('/(tabs)') }]
          );
        } else {
          Alert.alert(
            'Account Created! 🎉',
            'Verification link has been sent to your email. Please click it to confirm your account and log in automatically.',
            [{ text: 'OK' }]
          );
        }
      } else {
        // Check if user/account is registered
        const { data: existCheck, error: checkError } = await supabase.rpc('check_user_exists', {
          p_email: sanitizedEmail,
          p_phone: sanitizedPhone,
        });

        if (checkError) {
          console.error('[SignIn] check_user_exists error:', checkError);
        } else {
          const result = existCheck?.[0];
          if (result) {
            if (isPhone && !result.phone_exists) {
              setEmailError('Mobile number not registered');
              setLoading(false);
              return;
            }
            if (!isPhone && !result.email_exists) {
              setEmailError('Email not registered');
              setLoading(false);
              return;
            }
          }
        }

        // Set isPerformingLogin flag to block background layout validations
        useAppStore.setState({ isPerformingLogin: true });

        // Check for active session BEFORE authentication
        const { hasActive } = await checkActiveSessionBeforeLogin(
          isPhone ? null : sanitizedEmail,
          isPhone ? sanitizedPhone : null
        );

        if (hasActive) {
          const continueLogin = await useAppStore.getState().showSessionConflict();
          if (!continueLogin) {
            useAppStore.setState({ isPerformingLogin: false });
            setLoading(false);
            return;
          }

          // Revoke old sessions first
          await revokeAllUserSessions(
            isPhone ? null : sanitizedEmail,
            isPhone ? sanitizedPhone : null
          );
        }

        // Authenticate
        const { data, error } = isPhone
          ? await supabase.auth.signInWithPassword({ phone: sanitizedPhone, password })
          : await supabase.auth.signInWithPassword({ email: sanitizedEmail, password });

        if (error) {
          useAppStore.setState({ isPerformingLogin: false });
          // If login failed, it must be because of incorrect password
          if (error.message.includes('credentials') || error.message.includes('password') || error.message.includes('Invalid')) {
            setPasswordError('Incorrect password. Please try again.');
            setLoading(false);
            return;
          }
          throw error;
        }

        if (data.user && data.session) {
          // Generate & Activate the session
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

          closeAuthPanel();
          if (profileData?.role === 'admin') {
            router.replace('/admin');
          } else {
            router.replace('/(tabs)');
          }
        }
      }
    } catch (error: any) {
      useAppStore.setState({ isPerformingLogin: false });
      Alert.alert('Authentication Failed', error.message);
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

        closeAuthPanel();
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

  // Animated styles
  const animatedHeroStyle = useAnimatedStyle(() => ({
    opacity: heroOpacity.value,
    transform: [{ translateY: heroTranslateY.value }],
  }));

  const animatedImageStyle = useAnimatedStyle(() => ({
    opacity: imageOpacity.value,
    transform: [{ scale: imageScale.value }],
  }));

  const animatedCardsStyle = useAnimatedStyle(() => ({
    opacity: cardsOpacity.value,
    transform: [{ translateY: cardsTranslateY.value }],
  }));

  const animatedBackdropStyle = useAnimatedStyle(() => ({
    opacity: backdropOpacity.value,
  }));

  const animatedPanelStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: panelY.value }],
  }));

  if (session) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={Colors.primary} />
      </View>
    );
  }

  const signatureDishes = [
    {
      id: '1',
      title: 'Classic Aloo Poori',
      price: '₹120',
      rating: '4.9',
      desc: '4 Pcs fluffy Poori served with our signature spicy potato curry, pickle, and onions.',
      image: 'https://lh3.googleusercontent.com/aida-public/AB6AXuC3m5LI1D8ye2kRerZa8CJAy0d4Ea0kG7LlK1cgUsbkWyEnEjzy1QLivEtz67tR3HADM1L6rGW32g9ET5hh6AuWeQWPeadFW_9ciap8VFlOeKFJOELOAWgJJYiV7-gDpKZMzjJV4wnHxuqfnZPlxzxinEks5kMGr8LerhIVbpg4EEzM2zKmlKR3MST1SUi8AtcUlXDJjBLZt185dvr2mCLYgoPTX1PNwLKawodGIuZNWJIJRr47YfeRhGaPCmNU_jObfDzwTwgc9lE',
    },
    {
      id: '2',
      title: 'Delhi Chole Bhature',
      price: '₹150',
      rating: '4.8',
      desc: '2 Giant Bhature paired with rich, dark Punjabi chole, mixed pickle, and green chutney.',
      image: 'https://lh3.googleusercontent.com/aida-public/AB6AXuC9AqBUbT3An9LlgMl2sDMDIX8f9DVP0WVAcLkuDA-5hmLYUpADd5EMUHSupl7BVR0TFpOEn-y_z9Su7m1_-5-H1wPgR1G7b0HvMZ1Ng0zYeIYg61e-MS3AIGzqoKA0CPXFecGaCwwKHaihVGTbDp4bPyyVNIhxxSOiIa7-jrRCqdpywZ7uZDtv91g_oSI1Kto-UHg7j7rTAiGQrmKxMak9IZ4ziRKzC-3B6883V1Pdly2XcvoZ0zlepz4dJBsxCvoBOuvQ-yGuUnQ',
    },
    {
      id: '3',
      title: 'Thick Mango Lassi',
      price: '₹80',
      rating: 'Best Seller',
      desc: 'Traditional hand-churned thick yogurt drink, blended with real mango pulp and topped with nuts.',
      image: 'https://lh3.googleusercontent.com/aida-public/AB6AXuBhchnD5aOTL3OGSaf7NQi3dNW5eKgJNAOaZc3Ao-joLbZ57YoxznAozOy8eG1Zt37HI7afkPq1QZltnoX9dpYjfD_qRwhvZSQQSrRDxTvaa7JkQ1_Rs2MveU1CVzpSDOFogEwXRbzbxFbIXxjBwOgbIILWczkPFocP_MkdcCTVIw_yKuQx5lQH7SyCiEHcg11_rqZ4PLBCElnG4xUswMy3eXmTHE-A1GH2ksjfegtsRVx0pe7goX9stSWrkKFDScxoQShF9Ip-Ko8',
    },
  ];

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <StatusBar barStyle="dark-content" backgroundColor={Colors.background} />
      
      {/* Top Navbar */}
      <View style={styles.navbar}>
        <View style={styles.logoContainer}>
          <Text style={styles.logoIcon}>🫓</Text>
          <Text style={styles.logoText}>PooriWala</Text>
        </View>
        <TouchableOpacity style={styles.navLoginBtn} onPress={() => openAuthPanel('login')}>
          <Text style={styles.navLoginText}>Login</Text>
        </TouchableOpacity>
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
        
        {/* Hero Section */}
        <Animated.View style={[styles.heroSection, animatedHeroStyle]}>
          <View style={styles.badgeRow}>
            <View style={styles.heroBadge}>
              <Text style={styles.heroBadgeText}>🔥 HOT & FRESH</Text>
            </View>
          </View>
          
          <Text style={styles.heroTitle}>
            Freshness You Can{'\n'}<Text style={styles.highlightText}>Taste</Text>, Tradition{'\n'}You Can <Text style={styles.highlightText}>Trust</Text>.
          </Text>
          
          <Text style={styles.heroSubtitle}>
            Experience the authentic taste of homemade Poori Sabzi, delivered piping hot to your doorstep. The comforting chaos of Indian street food meets modern convenience.
          </Text>

          <TouchableOpacity style={styles.mainCtaBtn} onPress={() => router.push('/signup')}>
            <Text style={styles.mainCtaText}>Order Now — Get 20% Off</Text>
          </TouchableOpacity>
        </Animated.View>

        {/* Hero Image */}
        <Animated.View style={[styles.heroImageWrapper, animatedImageStyle]}>
          <View style={styles.heroImageContainer}>
            <Image
              source={{ uri: 'https://lh3.googleusercontent.com/aida-public/AB6AXuBYn9tI5anDnKPWZXVrqPExOQFMczLZb0YyE5lCkLwniprBozDuyljbEXeXZCkq0E_RJCT6hNbKjKzqoez3zQiKkMs6afvDTanJ0vir9m9tS2mbTD2Ng6a05FRb4wVhKIXCSHSWByax7JR4d2MaUhZdW3V6QkN4kIrSvpiR-45Tw6knaMWXM2I1hYadwMeqQFztAIOUdK8BKpanKtS7c-xCvD8zX8I0e2FJU3Tk0s-HVHtuAq6zTVvcFEJB8XZLV97NJ7XRtnq00qM' }}
              style={styles.heroImage}
              resizeMode="cover"
            />
          </View>
        </Animated.View>

        {/* Value Propositions */}
        <Animated.View style={[styles.valueSection, animatedCardsStyle]}>
          <View style={styles.valueCard}>
            <View style={styles.valueEmojiCircle}>
              <Text style={styles.valueEmoji}>🍲</Text>
            </View>
            <Text style={styles.valueTitle}>Homemade Quality</Text>
            <Text style={styles.valueDesc}>
              Prepared with love using traditional family recipes, ensuring every bite feels like home.
            </Text>
          </View>

          <View style={styles.valueCard}>
            <View style={styles.valueEmojiCircle}>
              <Text style={styles.valueEmoji}>⚡</Text>
            </View>
            <Text style={styles.valueTitle}>Lightning Fast Delivery</Text>
            <Text style={styles.valueDesc}>
              We promise hot food. Our specialized packaging keeps your Poori puffed and Sabzi steaming.
            </Text>
          </View>

          <View style={styles.valueCard}>
            <View style={styles.valueEmojiCircle}>
              <Text style={styles.valueEmoji}>🌶️</Text>
            </View>
            <Text style={styles.valueTitle}>Authentic Flavors</Text>
            <Text style={styles.valueDesc}>
              No shortcuts. We use whole spices ground fresh daily to deliver that unmistakable street-food punch.
            </Text>
          </View>
        </Animated.View>

        {/* Signature Dishes */}
        <View style={styles.dishesSection}>
          <Text style={styles.sectionHeading}>Our Signature Dishes</Text>
          <Text style={styles.sectionSubtitle}>The classics, perfected over generations.</Text>

          <View style={styles.dishList}>
            {signatureDishes.map((dish) => (
              <View key={dish.id} style={styles.dishCard}>
                <Image source={{ uri: dish.image }} style={styles.dishImage} resizeMode="cover" />
                
                {/* Rating Badge */}
                <View style={styles.dishBadge}>
                  <Text style={styles.dishBadgeText}>
                    {dish.id === '3' ? '🏆 ' : '⭐ '}{dish.rating}
                  </Text>
                </View>

                <View style={styles.dishInfo}>
                  <View style={styles.dishHeaderRow}>
                    <Text style={styles.dishTitle}>{dish.title}</Text>
                    <Text style={styles.dishPrice}>{dish.price}</Text>
                  </View>
                  <Text style={styles.dishDesc}>{dish.desc}</Text>
                  
                  <TouchableOpacity style={styles.addToCartBtn} onPress={() => openAuthPanel('login')}>
                    <Text style={styles.addToCartText}>Login to Order</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ))}
          </View>
        </View>

        {/* Brand Footer */}
        <View style={styles.footer}>
          <Text style={styles.footerLogo}>PooriWala</Text>
          <Text style={styles.footerTagline}>
            Bringing the authentic, aromatic chaos of Indian street food to your modern dining table.
          </Text>
          <View style={styles.footerDivider} />
          <Text style={styles.footerCopy}>
            © 2024 PooriWala. Aromatic & Homemade. All rights reserved.
          </Text>
        </View>
      </ScrollView>

      {/* Integrated Auth Slide-Down Panel */}
      {panelVisible && (
        <View style={StyleSheet.absoluteFillObject} pointerEvents="box-none">
          {/* Fading Backdrop */}
          <Animated.View style={[styles.backdrop, animatedBackdropStyle]}>
            <TouchableOpacity style={{ flex: 1 }} activeOpacity={1} onPress={closeAuthPanel} />
          </Animated.View>

          {/* Sliding Panel wrapped in KeyboardAvoidingView */}
          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
            style={styles.keyboardAvoidingContainer}
            pointerEvents="box-none"
            keyboardVerticalOffset={0}
          >
            <Animated.View style={[styles.authPanel, animatedPanelStyle]}>
              {authMode === 'signup' && (
                <LinearGradient
                  colors={['rgba(255, 107, 53, 0.08)', 'rgba(255, 248, 245, 0)']}
                  style={styles.steamWisp}
                  start={{ x: 0.5, y: 0 }}
                  end={{ x: 0.5, y: 1 }}
                />
              )}
              
              {/* Close Button shifted below notch */}
              <TouchableOpacity
                style={[styles.closeBtn, { top: (insets.top || 20) + 12 }]}
                onPress={closeAuthPanel}
              >
                <Text style={styles.closeBtnText}>✕</Text>
              </TouchableOpacity>

              <ScrollView
                style={{ width: '100%' }}
                bounces={false}
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
                automaticallyAdjustKeyboardInsets={true}
                contentContainerStyle={[
                  styles.authScrollContent,
                  { paddingTop: (insets.top || 20) + Spacing.lg }
                ]}
              >
                {/* LOGIN VIEW */}
                  <View style={styles.formContainer}>
                    {/* Hero Graphic inside sheet */}
                    <View style={styles.stitchHeroContainer}>
                      <Image
                        source={{ uri: 'https://lh3.googleusercontent.com/aida-public/AB6AXuAweWfxBsPIJdlHPEJE2SoXMfgYX6Am7KVvGEHdXx3D1zvsZoxARc87UF84LAyIrs7VBZ8pthzK2mkNUFHvmZcKcBHBvggWY7EdfkhvIsH91xc77kLktN59qh6CUuE1kUGB1smHaDxjlKpTUbGw9Kh8anuh1teqC3Pv3kc1r5SWivYegDMvf7KTXFeqHWOeQG1SIieowSPK7lpYFc87nb1NoNa35rkANlsTXSjVyeIXh4SC7FqgV5czUuXBZGgOSyEnMPTrUdTOGvY' }}
                        style={styles.stitchHeroImage}
                        resizeMode="cover"
                      />
                      <View style={styles.stitchHeroOverlay} />
                    </View>

                    <View style={styles.stitchHeader}>
                      <Text style={styles.stitchTitle}>Welcome Back</Text>
                      <Text style={styles.stitchSubtitle}>Enter your details to satisfy your cravings.</Text>
                    </View>

                    {/* Honeypot field (hidden from real users but visible to bots/autofill) */}
                    <TextInput
                      style={{ position: 'absolute', width: 0, height: 0, opacity: 0 }}
                      value={botHoneypot}
                      onChangeText={setBotHoneypot}
                      tabIndex={-1}
                      autoComplete="off"
                    />

                    {/* Email Input */}
                    <Text style={styles.stitchInputLabel}>Email or Mobile Number</Text>
                    <View
                      style={[
                        styles.stitchInputContainer,
                        focusedField === 'email' && styles.stitchInputContainerFocused,
                        emailError ? styles.stitchInputContainerError : null,
                        emailError ? { marginBottom: Spacing.sm } : null,
                      ]}
                    >
                      <Text style={styles.stitchInputIcon}>✉️</Text>
                      <TextInput
                        style={styles.stitchTextInput}
                        placeholder="you@example.com or 9876543210"
                        placeholderTextColor={Colors.outline}
                        value={email}
                        onChangeText={handleEmailChange}
                        keyboardType="default"
                        autoCapitalize="none"
                        onFocus={() => setFocusedField('email')}
                        onBlur={handleEmailBlur}
                      />
                    </View>
                    {emailError ? (
                      <Text style={styles.stitchErrorText}>{emailError}</Text>
                    ) : null}

                    {/* Password Input */}
                    <Text style={styles.stitchInputLabel}>Password</Text>
                    <View
                      style={[
                        styles.stitchInputContainer,
                        focusedField === 'password' && styles.stitchInputContainerFocused,
                        passwordError ? styles.stitchInputContainerError : null,
                        passwordError ? { marginBottom: Spacing.sm } : null,
                      ]}
                    >
                      <Text style={styles.stitchInputIcon}>🔒</Text>
                      <TextInput
                        style={styles.stitchTextInput}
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
                        <Text style={styles.passwordToggleText}>{showPassword ? '👁️' : '🙈'}</Text>
                      </TouchableOpacity>
                    </View>
                    {passwordError ? (
                      <Text style={styles.stitchErrorText}>{passwordError}</Text>
                    ) : null}

                    {/* CTA Button */}
                    <TouchableOpacity
                      style={[styles.stitchSubmitBtn, loading && styles.stitchSubmitBtnDisabled]}
                      onPress={handleAuth}
                      disabled={loading}
                      activeOpacity={0.9}
                    >
                      {loading ? (
                        <ActivityIndicator color={Colors.white} />
                      ) : (
                        <View style={styles.submitBtnContent}>
                          <Text style={styles.stitchSubmitBtnText}>Proceed to Order</Text>
                          <Text style={styles.submitBtnArrow}>➔</Text>
                        </View>
                      )}
                    </TouchableOpacity>

                    {/* Divider */}
                    <View style={styles.stitchDividerRow}>
                      <View style={styles.stitchDividerLine} />
                      <Text style={styles.stitchDividerText}>Or continue with</Text>
                      <View style={styles.stitchDividerLine} />
                    </View>

                    {/* Social Logins */}
                    <View style={styles.stitchSocialRow}>
                      <TouchableOpacity 
                        style={styles.stitchSocialBtn} 
                        activeOpacity={0.8}
                        onPress={handleGoogleLogin}
                        disabled={loading}
                      >
                        <Text style={styles.socialIcon}>🌐</Text>
                        <Text style={styles.socialBtnText}>Google</Text>
                      </TouchableOpacity>
                      <TouchableOpacity 
                        style={styles.stitchSocialBtn} 
                        activeOpacity={0.8}
                        onPress={() => Alert.alert('Apple Login', 'Apple ID authentication will be available in the production build.')}
                      >
                        <Text style={styles.socialIcon}>🍎</Text>
                        <Text style={styles.socialBtnText}>Apple</Text>
                      </TouchableOpacity>
                    </View>

                    {/* Switch link */}
                    <TouchableOpacity
                      style={styles.stitchSwitchLink}
                      onPress={() => {
                        closeAuthPanel();
                        router.push('/signup');
                      }}
                    >
                      <Text style={styles.stitchSwitchLinkText}>
                        New to PooriWala? <Text style={styles.highlightLinkText}>Create Account</Text>
                      </Text>
                    </TouchableOpacity>
                  </View>
              </ScrollView>
            </Animated.View>
          </KeyboardAvoidingView>
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  loadingContainer: {
    flex: 1,
    backgroundColor: Colors.background,
    justifyContent: 'center',
    alignItems: 'center',
  },
  navbar: {
    height: 72,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.xl,
    backgroundColor: Colors.background,
    borderBottomWidth: 1,
    borderBottomColor: Colors.surfaceContainer,
  },
  logoContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  logoIcon: {
    fontSize: 26,
    marginRight: 6,
  },
  logoText: {
    fontSize: 22,
    fontWeight: '900',
    color: Colors.primary,
    letterSpacing: -0.5,
  },
  navLoginBtn: {
    backgroundColor: 'rgba(255, 107, 53, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255, 107, 53, 0.2)',
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.sm,
    borderRadius: Radius.full,
  },
  navLoginText: {
    color: Colors.primary,
    fontWeight: '700',
    fontSize: 14,
  },
  scrollContent: {
    paddingBottom: Spacing.xxxl,
  },
  heroSection: {
    paddingHorizontal: Spacing.xl,
    paddingTop: Spacing.xxl,
    paddingBottom: Spacing.xl,
    alignItems: 'center',
  },
  badgeRow: {
    flexDirection: 'row',
    marginBottom: Spacing.md,
  },
  heroBadge: {
    backgroundColor: 'rgba(255, 107, 53, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255, 107, 53, 0.15)',
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.xs,
    borderRadius: Radius.full,
  },
  heroBadgeText: {
    color: Colors.primaryDark,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.2,
  },
  heroTitle: {
    fontSize: 32,
    fontWeight: '900',
    textAlign: 'center',
    color: Colors.onBackground,
    lineHeight: 40,
    marginBottom: Spacing.md,
    letterSpacing: -0.5,
  },
  highlightText: {
    color: Colors.primary,
  },
  heroSubtitle: {
    fontSize: 15,
    lineHeight: 22,
    textAlign: 'center',
    color: Colors.onSurfaceVariant,
    marginBottom: Spacing.xl,
    paddingHorizontal: Spacing.md,
  },
  mainCtaBtn: {
    backgroundColor: Colors.primary,
    paddingHorizontal: Spacing.xxxl,
    paddingVertical: 16,
    borderRadius: Radius.full,
    width: '100%',
    alignItems: 'center',
    shadowColor: Colors.primary,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.25,
    shadowRadius: 15,
    elevation: 6,
  },
  mainCtaText: {
    color: Colors.white,
    fontSize: 17,
    fontWeight: '800',
  },
  heroImageWrapper: {
    paddingHorizontal: Spacing.xl,
    marginBottom: Spacing.xxxl,
  },
  heroImageContainer: {
    width: '100%',
    aspectRatio: 1.3,
    borderRadius: Radius.xl + 4,
    overflow: 'hidden',
    shadowColor: Colors.black,
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.1,
    shadowRadius: 20,
    elevation: 8,
  },
  heroImage: {
    width: '100%',
    height: '100%',
  },
  valueSection: {
    paddingHorizontal: Spacing.xl,
    gap: Spacing.lg,
    marginBottom: Spacing.xxxl,
  },
  valueCard: {
    backgroundColor: Colors.white,
    padding: Spacing.xl,
    borderRadius: Radius.xl,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: Colors.surfaceContainer,
    shadowColor: Colors.black,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.06,
    shadowRadius: 10,
    elevation: 2,
  },
  valueEmojiCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: 'rgba(255, 107, 53, 0.05)',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: Spacing.md,
  },
  valueEmoji: {
    fontSize: 28,
  },
  valueTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: Colors.onBackground,
    marginBottom: Spacing.xs,
  },
  valueDesc: {
    fontSize: 14,
    lineHeight: 20,
    color: Colors.onSurfaceVariant,
    textAlign: 'center',
  },
  dishesSection: {
    paddingHorizontal: Spacing.xl,
    marginBottom: Spacing.xxxl,
  },
  sectionHeading: {
    fontSize: 24,
    fontWeight: '900',
    color: Colors.onBackground,
    textAlign: 'center',
    marginBottom: Spacing.xs,
    letterSpacing: -0.5,
  },
  sectionSubtitle: {
    fontSize: 14,
    color: Colors.onSurfaceVariant,
    textAlign: 'center',
    marginBottom: Spacing.xl,
  },
  dishList: {
    gap: Spacing.xl,
  },
  dishCard: {
    backgroundColor: Colors.white,
    borderRadius: Radius.xl,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: Colors.surfaceContainer,
    shadowColor: Colors.shadowDark,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.6,
    shadowRadius: 12,
    elevation: 3,
  },
  dishImage: {
    width: '100%',
    height: 200,
  },
  dishBadge: {
    position: 'absolute',
    top: Spacing.md,
    right: Spacing.md,
    backgroundColor: Colors.white,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.xs,
    borderRadius: Radius.full,
    shadowColor: Colors.black,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 2,
  },
  dishBadgeText: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.onBackground,
  },
  dishInfo: {
    padding: Spacing.xl,
  },
  dishHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.sm,
  },
  dishTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: Colors.onBackground,
  },
  dishPrice: {
    fontSize: 20,
    fontWeight: '800',
    color: Colors.primary,
  },
  dishDesc: {
    fontSize: 14,
    lineHeight: 20,
    color: Colors.onSurfaceVariant,
    marginBottom: Spacing.xl,
  },
  addToCartBtn: {
    backgroundColor: Colors.secondaryContainer,
    paddingVertical: 14,
    borderRadius: Radius.full,
    alignItems: 'center',
  },
  addToCartText: {
    color: Colors.secondaryDark,
    fontWeight: '800',
    fontSize: 15,
  },
  footer: {
    backgroundColor: Colors.surfaceContainer,
    paddingVertical: Spacing.xxxl,
    paddingHorizontal: Spacing.xl,
    alignItems: 'center',
    borderTopLeftRadius: Radius.xl,
    borderTopRightRadius: Radius.xl,
  },
  footerLogo: {
    fontSize: 24,
    fontWeight: '900',
    color: Colors.primary,
    marginBottom: Spacing.sm,
    letterSpacing: -0.5,
  },
  footerTagline: {
    fontSize: 13,
    lineHeight: 18,
    color: Colors.onSurfaceVariant,
    textAlign: 'center',
    marginBottom: Spacing.xl,
  },
  footerDivider: {
    width: '100%',
    height: 1,
    backgroundColor: Colors.surfaceContainerHigh,
    marginBottom: Spacing.xl,
  },
  footerCopy: {
    fontSize: 12,
    color: Colors.onSurfaceVariant,
    textAlign: 'center',
  },

  // Auth Slide-Down panel styles
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: Colors.black,
  },
  authPanelWrapper: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    zIndex: 999,
    justifyContent: 'flex-end',
  },
  keyboardAvoidingContainer: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'flex-end',
    zIndex: 999,
  },
  authPanel: {
    backgroundColor: Colors.background,
    shadowColor: Colors.black,
    shadowOffset: { width: 0, height: -10 },
    shadowOpacity: 0.12,
    shadowRadius: 24,
    elevation: 10,
    width: '100%',
    height: '100%',
    overflow: 'hidden',
  },
  steamWisp: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 150,
    zIndex: 0,
  },
  authScrollContent: {
    paddingHorizontal: Spacing.xl,
    paddingTop: Spacing.md,
    paddingBottom: Spacing.xxxl + 20,
    alignItems: 'center',
  },
  panelHandle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: Colors.surfaceContainerHigh,
    marginBottom: Spacing.md,
  },
  closeBtn: {
    position: 'absolute',
    top: 16,
    right: Spacing.xl,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: Colors.surfaceContainer,
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 10,
  },
  closeBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: Colors.onSurfaceVariant,
  },
  formContainer: {
    width: '100%',
  },
  stitchHeroContainer: {
    width: '100%',
    aspectRatio: 1.5,
    borderRadius: 24,
    overflow: 'hidden',
    marginBottom: Spacing.lg,
    position: 'relative',
  },
  stitchHeroImage: {
    width: '100%',
    height: '100%',
  },
  stitchHeroOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(255, 248, 245, 0.15)',
  },
  stitchHeader: {
    width: '100%',
    alignItems: 'flex-start',
    marginBottom: Spacing.xl,
  },
  stitchTitle: {
    fontSize: 26,
    fontWeight: '900',
    color: Colors.primaryDark,
    marginBottom: 4,
  },
  stitchSubtitle: {
    fontSize: 14,
    color: Colors.onSurfaceVariant,
    lineHeight: 20,
  },
  stitchInputLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.onSurface,
    marginBottom: 6,
    alignSelf: 'flex-start',
    paddingLeft: 4,
  },
  stitchInputContainer: {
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
  stitchInputContainerFocused: {
    borderColor: Colors.primary,
    borderWidth: 1.5,
  },
  stitchInputIcon: {
    fontSize: 18,
    marginRight: 10,
    color: Colors.onSurfaceVariant,
  },
  stitchTextInput: {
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
  highlightLinkText: {
    color: Colors.primary,
    fontWeight: '700',
  },
  stitchSubmitBtn: {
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
  stitchSubmitBtnDisabled: {
    opacity: 0.7,
  },
  submitBtnContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.sm,
  },
  stitchSubmitBtnText: {
    color: Colors.white,
    fontSize: 16,
    fontWeight: '800',
  },
  submitBtnArrow: {
    color: Colors.white,
    fontSize: 16,
    fontWeight: 'bold',
  },
  stitchDividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '100%',
    marginVertical: Spacing.sm,
  },
  stitchDividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: Colors.surfaceContainerHighest,
  },
  stitchDividerText: {
    fontSize: 12,
    color: Colors.onSurfaceVariant,
    paddingHorizontal: Spacing.md,
  },
  stitchSocialRow: {
    flexDirection: 'row',
    gap: Spacing.md,
    width: '100%',
    marginVertical: Spacing.md,
  },
  stitchSocialBtn: {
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
  stitchSwitchLink: {
    width: '100%',
    alignItems: 'center',
    paddingVertical: Spacing.md,
  },
  stitchSwitchLinkText: {
    fontSize: 14,
    color: Colors.onSurfaceVariant,
  },
  stitchInputContainerError: {
    borderColor: Colors.error,
    borderWidth: 1.5,
  },
  stitchErrorText: {
    color: Colors.error,
    fontSize: 12,
    fontWeight: '600',
    marginTop: -Spacing.md + 2,
    marginBottom: Spacing.md,
    paddingLeft: Spacing.sm,
    alignSelf: 'flex-start',
  },
});
