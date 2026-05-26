import React, { useEffect, useState, useRef, useCallback } from 'react';
import {
  View, Text, ScrollView, StyleSheet, TouchableOpacity,
  FlatList, Animated, RefreshControl, Dimensions, Image,
  Platform, StatusBar,
} from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LinearGradient } from 'expo-linear-gradient';
import { Colors, Radius, Spacing } from '../../lib/theme';
import { supabase } from '../../lib/supabase';
import { MenuItem, Category, Order } from '../../lib/types';
import { useAppStore } from '../../lib/store';
import FoodCard from '../../components/FoodCard';
import CartBar from '../../components/CartBar';

const { width: W } = Dimensions.get('window');

const BANNERS = [
  { id: '1', title: 'Grand Poori\nFeast', desc: '5 Pooris · 2 Sabzis · Halwa', price: '149', orig: '199', tag: '🔥 TODAY\'S SPECIAL', emoji: '🫓', colors: ['#FF6B35', '#E8451A'] as [string, string] },
  { id: '2', title: 'Suji Halwa\nDelight',  desc: 'Rich aromatic desi ghee dessert',  price: '59',  orig: '79',  tag: '✨ SWEET TREAT',    emoji: '🍯', colors: ['#2E7D32', '#1B5E20'] as [string, string] },
  { id: '3', title: 'Chole Bhature\nCombo', desc: '2 Bhature + Spiced Chole',          price: '129', orig: '159', tag: '⭐ BESTSELLER',      emoji: '🍛', colors: ['#F57F17', '#E65100'] as [string, string] },
];

const QUICK_ACTIONS = [
  { icon: '🍽️', label: 'Full Menu',   color: '#FFF3EE', route: '/menu' },
  { icon: '📋', label: 'My Orders',   color: '#EEF6FF', route: '/(tabs)/orders' },
  { icon: '👤', label: 'Profile',     color: '#F3FFF3', route: '/(tabs)/profile' },
  { icon: '🛒', label: 'Cart',        color: '#FFF8EE', route: '/cart' },
];

export default function HomeScreen() {
  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [activeOrder, setActiveOrder] = useState<Order | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [storeOpen, setStoreOpen] = useState(true);
  const [itemRatings, setItemRatings] = useState<Record<string, string>>({});
  const [totalOrders, setTotalOrders] = useState(0);
  const [bannerIdx, setBannerIdx] = useState(0);

  const session = useAppStore((s) => s.session);
  const profile = useAppStore((s) => s.profile);
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const bottomPad = Platform.OS === 'android' ? Math.max(insets.bottom, 8) : insets.bottom;

  const fadeAnim = useRef(new Animated.Value(0)).current;
  const headerScale = useRef(new Animated.Value(0.96)).current;
  const bannerScrollX = useRef(new Animated.Value(0)).current;
  const bannerRef = useRef<FlatList>(null);

  const getGreeting = () => {
    const h = new Date().getHours();
    if (h < 12) return { text: 'Good Morning', emoji: '☀️' };
    if (h < 17) return { text: 'Good Afternoon', emoji: '🌤️' };
    return { text: 'Good Evening', emoji: '🌙' };
  };

  const getStatusLabel = (s: string) => {
    const map: Record<string, string> = {
      received: '📋 Order received & confirmed',
      preparing: '👨‍🍳 Chef is cooking your meal',
      out_for_delivery: '🛵 Rider is on the way!',
    };
    return map[s] || 'Processing…';
  };

  const calculateRatings = useCallback(async () => {
    try {
      const allKeys = await AsyncStorage.getAllKeys();
      const rKeys = allKeys.filter(k => k.startsWith('pooriwala_order_rating_'));
      if (!rKeys.length) return;
      const pairs = await AsyncStorage.multiGet(rKeys);
      const orderRatings: Record<string, number> = {};
      for (const [k, v] of pairs) {
        if (v) orderRatings[k.replace('pooriwala_order_rating_', '')] = parseInt(v, 10);
      }
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      const { data: orders } = await supabase
        .from('orders').select('id, order_items(menu_item_id)')
        .eq('user_id', user.id).in('id', Object.keys(orderRatings));
      if (!orders) return;
      const sums: Record<string, number> = {};
      const counts: Record<string, number> = {};
      for (const ord of orders) {
        const rating = orderRatings[ord.id];
        if (!rating) continue;
        for (const oi of (ord as any).order_items || []) {
          const mid = oi.menu_item_id;
          sums[mid] = (sums[mid] || 0) + rating;
          counts[mid] = (counts[mid] || 0) + 1;
        }
      }
      const avgs: Record<string, string> = {};
      for (const mid in sums) avgs[mid] = (sums[mid] / counts[mid]).toFixed(1);
      setItemRatings(avgs);
    } catch (_) {}
  }, []);

  const fetchActiveOrder = useCallback(async () => {
    if (!session) return;
    const { data } = await supabase.from('orders').select('*')
      .eq('user_id', session.user.id)
      .in('status', ['received', 'preparing', 'out_for_delivery'])
      .order('created_at', { ascending: false }).limit(1);
    setActiveOrder(data?.[0] ?? null);
  }, [session]);

  const fetchData = useCallback(async () => {
    const [mRes, cRes, sRes] = await Promise.all([
      supabase.from('menu_items').select('*').eq('is_available', true).order('is_bestseller', { ascending: false }),
      supabase.from('categories').select('*').eq('is_active', true).order('display_order'),
      supabase.from('store_settings').select('value').eq('key', 'store_open').single(),
    ]);
    if (mRes.data) setMenuItems(mRes.data);
    if (cRes.data) setCategories(cRes.data);
    if (sRes.data) setStoreOpen(sRes.data.value);
    await Promise.all([fetchActiveOrder(), calculateRatings()]);

    if (session) {
      const { data } = await supabase.from('orders')
        .select('id').eq('user_id', session.user.id).eq('status', 'delivered');
      if (data) setTotalOrders(data.length);
    }
  }, [session, fetchActiveOrder, calculateRatings]);

  const onRefresh = async () => { setRefreshing(true); await fetchData(); setRefreshing(false); };

  useEffect(() => {
    fetchData();
    Animated.parallel([
      Animated.timing(fadeAnim, { toValue: 1, duration: 500, useNativeDriver: true }),
      Animated.spring(headerScale, { toValue: 1, tension: 60, friction: 9, useNativeDriver: true }),
    ]).start();

    // Realtime: store open/close
    const storeChannel = supabase.channel('home-store')
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'store_settings', filter: 'key=eq.store_open' },
        (p: any) => { if (p.new) setStoreOpen(p.new.value); }).subscribe();

    // Realtime: menu changes by admin (availability, specials, bestsellers)
    const menuChannel = supabase.channel('home-menu')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'menu_items' },
        () => { fetchData(); }).subscribe();

    // Realtime: category changes by admin
    const catChannel = supabase.channel('home-cats')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'categories' },
        () => { fetchData(); }).subscribe();

    let ordCh: any;
    if (session) {
      ordCh = supabase.channel('home-orders')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'orders', filter: `user_id=eq.${session.user.id}` },
          () => fetchActiveOrder()).subscribe();
    }

    const timer = setInterval(() => {
      setBannerIdx(prev => {
        const next = (prev + 1) % BANNERS.length;
        bannerRef.current?.scrollToIndex({ index: next, animated: true });
        return next;
      });
    }, 4000);

    return () => {
      supabase.removeChannel(storeChannel);
      supabase.removeChannel(menuChannel);
      supabase.removeChannel(catChannel);
      if (ordCh) supabase.removeChannel(ordCh);
      clearInterval(timer);
    };
  }, [session]);

  const { text: greetText, emoji: greetEmoji } = getGreeting();
  const userName = profile?.full_name?.split(' ')[0] || 'Foodie';
  // All three sections only ever show items where is_available === true
  // (the fetch already filters this, but we double-guard here for safety)
  const availableItems = menuItems.filter(i => i.is_available);
  const todaysSpecials = availableItems.filter(i => i.is_todays_special);
  const popularItems  = availableItems.filter(i => i.is_bestseller);
  // "New on Menu" = available items the admin hasn't labelled as special or bestseller
  const newItems      = availableItems.filter(i => !i.is_bestseller && !i.is_todays_special).slice(0, 6);

  return (
    <Animated.View style={{ flex: 1, opacity: fadeAnim }}>
      <StatusBar barStyle="light-content" backgroundColor="transparent" translucent />

      <ScrollView
        style={styles.root}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 130 + bottomPad }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.primary} />}
      >
        {/* ─── HERO HEADER ─── */}
        <LinearGradient colors={['#FF6B35', '#E8451A', '#C73200']} style={[styles.hero, { paddingTop: insets.top + 16 }]}>
          <View style={styles.heroInner}>
            {/* Top row */}
            <View style={styles.heroTopRow}>
              <View>
                <Text style={styles.heroGreeting}>{greetEmoji}  {greetText}</Text>
                <Text style={styles.heroName}>{userName}!</Text>
              </View>
              <View style={styles.vegPill}>
                <Text style={{ fontSize: 11 }}>🌱</Text>
                <Text style={styles.vegPillText}>100% VEG</Text>
              </View>
            </View>

            {/* Subtitle */}
            <Text style={styles.heroSub}>Homestyle food, delivered fresh 🍽️</Text>

            {/* Store closed pill */}
            {!storeOpen && (
              <View style={styles.closedPill}>
                <Text style={styles.closedPillText}>⚠️  We're closed right now — check back soon!</Text>
              </View>
            )}

            {/* Stats row (only when user has orders) */}
            {totalOrders > 0 && (
              <View style={styles.heroStats}>
                <View style={styles.heroStat}><Text style={styles.heroStatVal}>{totalOrders}</Text><Text style={styles.heroStatLbl}>Orders</Text></View>
                <View style={styles.heroStatDiv} />
                <View style={styles.heroStat}><Text style={styles.heroStatVal}>⭐ 4.8</Text><Text style={styles.heroStatLbl}>Rating</Text></View>
                <View style={styles.heroStatDiv} />
                <View style={styles.heroStat}><Text style={styles.heroStatVal}>20 min</Text><Text style={styles.heroStatLbl}>Delivery</Text></View>
              </View>
            )}
          </View>

          {/* Wave cutout */}
          <View style={styles.wave} />
        </LinearGradient>

        {/* ─── LIVE ORDER TRACKER ─── */}
        {activeOrder && (
          <TouchableOpacity
            style={styles.liveCard}
            onPress={() => router.push({ pathname: '/order-tracking', params: { orderId: activeOrder.id } })}
            activeOpacity={0.88}
          >
            <LinearGradient colors={['#1E1B18', '#2D2420']} style={styles.liveGradient}>
              <View style={styles.liveDot} />
              <View style={{ flex: 1 }}>
                <Text style={styles.liveTitle}>Live Order Tracking</Text>
                <Text style={styles.liveStatus}>{getStatusLabel(activeOrder.status)}</Text>
              </View>
              <Text style={styles.liveArrow}>Track ›</Text>
            </LinearGradient>
          </TouchableOpacity>
        )}

        {/* ─── QUICK ACTIONS ─── */}
        <View style={styles.quickGrid}>
          {QUICK_ACTIONS.map((a) => (
            <TouchableOpacity
              key={a.label}
              style={[styles.quickCard, { backgroundColor: a.color }]}
              onPress={() => router.push(a.route as any)}
              activeOpacity={0.8}
            >
              <Text style={styles.quickIcon}>{a.icon}</Text>
              <Text style={styles.quickLabel}>{a.label}</Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* ─── PROMO BANNERS ─── */}
        <View style={styles.bannerWrap}>
          <FlatList
            ref={bannerRef}
            data={BANNERS}
            horizontal pagingEnabled
            showsHorizontalScrollIndicator={false}
            keyExtractor={i => i.id}
            onScroll={Animated.event([{ nativeEvent: { contentOffset: { x: bannerScrollX } } }], { useNativeDriver: false })}
            onMomentumScrollEnd={e => setBannerIdx(Math.round(e.nativeEvent.contentOffset.x / (W - 40)))}
            snapToInterval={W - 40}
            decelerationRate="fast"
            renderItem={({ item }) => (
              <LinearGradient colors={item.colors} style={styles.banner}>
                <View style={{ flex: 1 }}>
                  <View style={styles.bannerTag}><Text style={styles.bannerTagText}>{item.tag}</Text></View>
                  <Text style={styles.bannerTitle}>{item.title}</Text>
                  <Text style={styles.bannerDesc}>{item.desc}</Text>
                  <View style={styles.bannerPriceRow}>
                    <Text style={styles.bannerPrice}>₹{item.price}</Text>
                    <Text style={styles.bannerOrig}>₹{item.orig}</Text>
                    <View style={styles.bannerSavePill}>
                      <Text style={styles.bannerSaveText}>SAVE ₹{parseInt(item.orig) - parseInt(item.price)}</Text>
                    </View>
                  </View>
                </View>
                <Text style={styles.bannerEmoji}>{item.emoji}</Text>
              </LinearGradient>
            )}
          />
          <View style={styles.dots}>
            {BANNERS.map((_, i) => (
              <View key={i} style={[styles.dot, bannerIdx === i && styles.dotActive]} />
            ))}
          </View>
        </View>

        {/* ─── DELIVERY INFO STRIP ─── */}
        <View style={styles.infoStrip}>
          {[['⚡', 'Fast Delivery', '~20 mins'], ['🌱', 'Pure Veg', '100%'], ['🏠', 'Home Style', 'Fresh Daily']].map(([ic, t, s]) => (
            <View key={t} style={styles.infoItem}>
              <Text style={styles.infoIcon}>{ic}</Text>
              <Text style={styles.infoTitle}>{t}</Text>
              <Text style={styles.infoSub}>{s}</Text>
            </View>
          ))}
        </View>

        {/* ─── CATEGORIES ─── */}
        {categories.length > 0 && (
          <>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Browse Categories</Text>
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.catRow}>
              {categories.map(cat => (
                <TouchableOpacity
                  key={cat.id}
                  style={styles.catCard}
                  onPress={() => router.push({ pathname: '/menu', params: { category: cat.id } } as any)}
                  activeOpacity={0.75}
                >
                  <View style={styles.catIconBox}><Text style={styles.catEmoji}>{cat.icon}</Text></View>
                  <Text style={styles.catName}>{cat.name}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </>
        )}

        {/* ─── TODAY'S SPECIALS ─── */}
        {todaysSpecials.length > 0 && (
          <>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>🔥 Today's Specials</Text>
              <TouchableOpacity onPress={() => router.push('/menu' as any)}><Text style={styles.viewAll}>See all →</Text></TouchableOpacity>
            </View>
            <FlatList
              data={todaysSpecials}
              horizontal showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ paddingHorizontal: Spacing.xl, paddingBottom: 8 }}
              keyExtractor={i => i.id}
              renderItem={({ item }) => <FoodCard item={item} variant="vertical" rating={itemRatings[item.id]} />}
            />
          </>
        )}

        {/* ─── NEW ON MENU ─── */}
        {newItems.length > 0 && (
          <>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>🆕 New on Menu</Text>
            </View>
            <FlatList
              data={newItems}
              horizontal showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ paddingHorizontal: Spacing.xl, paddingBottom: 8, gap: 12 }}
              keyExtractor={i => `new-${i.id}`}
              renderItem={({ item }) => (
                <TouchableOpacity style={styles.newCard} activeOpacity={0.85}>
                  <Image source={{ uri: item.image_url }} style={styles.newImg} />
                  <View style={styles.newBadge}><Text style={styles.newBadgeText}>NEW</Text></View>
                  <View style={{ padding: 8 }}>
                    <Text style={styles.newName} numberOfLines={1}>{item.name}</Text>
                    <Text style={styles.newPrice}>₹{item.price}</Text>
                  </View>
                </TouchableOpacity>
              )}
            />
          </>
        )}

        {/* ─── POPULAR ITEMS ─── */}
        {popularItems.length > 0 && (
          <>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>⭐ Most Popular</Text>
              <TouchableOpacity onPress={() => router.push('/menu' as any)}><Text style={styles.viewAll}>View all →</Text></TouchableOpacity>
            </View>
            <View style={styles.popularList}>
              {popularItems.slice(0, 4).map(item => (
                <FoodCard key={item.id} item={item} variant="horizontal" rating={itemRatings[item.id]} />
              ))}
            </View>
          </>
        )}
      </ScrollView>

      <CartBar />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#F5F5F5' },

  // Hero
  hero: { paddingBottom: 0 },
  heroInner: { paddingHorizontal: Spacing.xl, paddingBottom: 20 },
  heroTopRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 8 },
  heroGreeting: { fontSize: 13, color: 'rgba(255,255,255,0.8)', fontWeight: '600', letterSpacing: 0.3 },
  heroName: { fontSize: 28, fontWeight: '900', color: '#FFF', letterSpacing: -0.5, marginTop: 2 },
  vegPill: { backgroundColor: 'rgba(255,255,255,0.18)', borderRadius: Radius.full, paddingHorizontal: 10, paddingVertical: 5, flexDirection: 'row', alignItems: 'center', gap: 4, borderWidth: 1, borderColor: 'rgba(255,255,255,0.3)' },
  vegPillText: { fontSize: 10, fontWeight: '800', color: '#FFF', letterSpacing: 0.5 },
  heroSub: { fontSize: 13, color: 'rgba(255,255,255,0.75)', fontWeight: '500', marginBottom: 14 },
  closedPill: { backgroundColor: 'rgba(0,0,0,0.3)', borderRadius: Radius.lg, padding: 10, marginBottom: 14 },
  closedPillText: { color: '#FFD97D', fontSize: 12, fontWeight: '700', textAlign: 'center' },
  heroStats: { flexDirection: 'row', backgroundColor: 'rgba(255,255,255,0.15)', borderRadius: Radius.lg, padding: 12, marginBottom: 4 },
  heroStat: { flex: 1, alignItems: 'center' },
  heroStatVal: { fontSize: 15, fontWeight: '900', color: '#FFF' },
  heroStatLbl: { fontSize: 10, color: 'rgba(255,255,255,0.7)', fontWeight: '600', marginTop: 2 },
  heroStatDiv: { width: 1, backgroundColor: 'rgba(255,255,255,0.25)', marginVertical: 2 },
  wave: { height: 28, backgroundColor: '#F5F5F5', borderTopLeftRadius: 28, borderTopRightRadius: 28, marginTop: -2 },

  // Live order
  liveCard: { marginHorizontal: Spacing.xl, marginTop: -14, marginBottom: Spacing.md, borderRadius: Radius.lg, overflow: 'hidden', elevation: 6, shadowColor: '#000', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.2, shadowRadius: 10 },
  liveGradient: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 14, gap: 12 },
  liveDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: '#4CAF50', shadowColor: '#4CAF50', shadowRadius: 6, shadowOpacity: 0.8, elevation: 4 },
  liveTitle: { fontSize: 13, fontWeight: '800', color: '#FFF' },
  liveStatus: { fontSize: 12, color: 'rgba(255,255,255,0.7)', marginTop: 2 },
  liveArrow: { fontSize: 13, fontWeight: '800', color: Colors.primaryLight },

  // Quick actions
  quickGrid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: Spacing.xl, gap: 10, marginBottom: Spacing.md, marginTop: Spacing.sm },
  quickCard: { width: (W - 50) / 2, borderRadius: Radius.lg, paddingVertical: 16, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderColor: 'rgba(0,0,0,0.06)', elevation: 1, shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.05, shadowRadius: 4 },
  quickIcon: { fontSize: 24 },
  quickLabel: { fontSize: 14, fontWeight: '700', color: Colors.onBackground },

  // Banners
  bannerWrap: { marginHorizontal: Spacing.xl, marginBottom: Spacing.md },
  banner: { width: W - 40, borderRadius: Radius.xl, padding: 20, flexDirection: 'row', alignItems: 'center', minHeight: 140 },
  bannerTag: { backgroundColor: 'rgba(255,255,255,0.22)', borderRadius: Radius.full, paddingHorizontal: 10, paddingVertical: 4, alignSelf: 'flex-start', marginBottom: 8 },
  bannerTagText: { fontSize: 10, fontWeight: '800', color: '#FFF', letterSpacing: 0.5 },
  bannerTitle: { fontSize: 20, fontWeight: '900', color: '#FFF', letterSpacing: -0.3, marginBottom: 4, lineHeight: 24 },
  bannerDesc: { fontSize: 12, color: 'rgba(255,255,255,0.8)', marginBottom: 10 },
  bannerPriceRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  bannerPrice: { fontSize: 22, fontWeight: '900', color: '#FFF' },
  bannerOrig: { fontSize: 13, color: 'rgba(255,255,255,0.6)', textDecorationLine: 'line-through' },
  bannerSavePill: { backgroundColor: 'rgba(255,255,255,0.25)', borderRadius: Radius.full, paddingHorizontal: 8, paddingVertical: 3 },
  bannerSaveText: { fontSize: 9, fontWeight: '900', color: '#FFF' },
  bannerEmoji: { fontSize: 56, marginLeft: 8 },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 6, marginTop: 10 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#DDD' },
  dotActive: { width: 18, backgroundColor: Colors.primary },

  // Info strip
  infoStrip: { flexDirection: 'row', marginHorizontal: Spacing.xl, marginBottom: Spacing.md, backgroundColor: '#FFF', borderRadius: Radius.lg, paddingVertical: 14, borderWidth: 1, borderColor: '#F0E6E0', elevation: 1, shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.04, shadowRadius: 4 },
  infoItem: { flex: 1, alignItems: 'center' },
  infoIcon: { fontSize: 20, marginBottom: 4 },
  infoTitle: { fontSize: 11, fontWeight: '800', color: Colors.onBackground },
  infoSub: { fontSize: 10, color: Colors.outline, fontWeight: '500' },

  // Categories
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: Spacing.xl, marginBottom: Spacing.sm, marginTop: Spacing.md },
  sectionTitle: { fontSize: 17, fontWeight: '800', color: Colors.onBackground, letterSpacing: -0.3 },
  viewAll: { fontSize: 13, fontWeight: '700', color: Colors.primary },
  catRow: { paddingHorizontal: Spacing.xl, paddingBottom: 8, gap: 10 },
  catCard: { alignItems: 'center', gap: 6 },
  catIconBox: { width: 60, height: 60, borderRadius: 18, backgroundColor: '#FFF', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#F0E6E0', elevation: 2, shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.06, shadowRadius: 6 },
  catEmoji: { fontSize: 28 },
  catName: { fontSize: 11, fontWeight: '700', color: Colors.onBackground, textAlign: 'center', maxWidth: 64 },

  // New arrivals
  newCard: { width: 130, backgroundColor: '#FFF', borderRadius: Radius.lg, overflow: 'hidden', borderWidth: 1, borderColor: '#F0E6E0', elevation: 2, shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.05, shadowRadius: 6 },
  newImg: { width: '100%', height: 88, backgroundColor: '#F5F5F5' },
  newBadge: { position: 'absolute', top: 8, left: 8, backgroundColor: Colors.primary, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 },
  newBadgeText: { fontSize: 9, fontWeight: '900', color: '#FFF', letterSpacing: 0.5 },
  newName: { fontSize: 12, fontWeight: '700', color: Colors.onBackground },
  newPrice: { fontSize: 13, fontWeight: '800', color: Colors.primary, marginTop: 2 },

  // Popular
  popularList: { paddingHorizontal: Spacing.xl, gap: 8 },
});
