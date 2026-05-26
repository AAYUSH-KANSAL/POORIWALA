import React, { useEffect, useState, useRef, useCallback } from 'react';
import {
  View,
  Text,
  ScrollView,
  FlatList,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  RefreshControl,
  Animated,
  Pressable,
  Image,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Colors, Radius, Spacing } from '../../lib/theme';
import { supabase } from '../../lib/supabase';
import { MenuItem, Category } from '../../lib/types';
import { useAppStore } from '../../lib/store';
import { useLocalSearchParams } from 'expo-router';
import FoodCard from '../../components/FoodCard';
import CartBar from '../../components/CartBar';

type SortOption = 'default' | 'price_asc' | 'price_desc' | 'rating' | 'name';

const SORT_LABELS: Record<SortOption, string> = {
  default: '✨ Default',
  price_asc: '↑ Price: Low',
  price_desc: '↓ Price: High',
  rating: '⭐ Top Rated',
  name: '🔤 A–Z',
};

function AnimatedCard({ item, index, rating }: { item: MenuItem; index: number; rating?: string }) {
  const anim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(anim, {
      toValue: 1,
      duration: 380,
      delay: index * 55,
      useNativeDriver: true,
    }).start();
  }, []);

  return (
    <Animated.View
      style={{
        opacity: anim,
        transform: [{ translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [24, 0] }) }],
      }}
    >
      <FoodCard item={item} variant="horizontal" rating={rating} />
    </Animated.View>
  );
}

export default function MenuScreen() {
  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [frequentItems, setFrequentItems] = useState<MenuItem[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [storeOpen, setStoreOpen] = useState(true);
  const [itemRatings, setItemRatings] = useState<Record<string, string>>({});
  const [sortOption, setSortOption] = useState<SortOption>('default');
  const [vegOnly, setVegOnly] = useState(false);
  const [showSort, setShowSort] = useState(false);
  const [listKey, setListKey] = useState(0);
  const session = useAppStore((s) => s.session);
  const { category } = useLocalSearchParams<{ category?: string }>();

  // Animations
  const headerAnim = useRef(new Animated.Value(0)).current;
  const sortPanelAnim = useRef(new Animated.Value(0)).current;
  const vegBtnScale = useRef(new Animated.Value(1)).current;
  const scrollY = useRef(new Animated.Value(0)).current;
  const searchFocusAnim = useRef(new Animated.Value(0)).current;
  const closedBannerAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(headerAnim, {
      toValue: 1, duration: 500, useNativeDriver: true,
    }).start();
  }, []);

  useEffect(() => {
    if (category) setSelectedCategory(category);
  }, [category]);

  useEffect(() => {
    Animated.timing(sortPanelAnim, {
      toValue: showSort ? 1 : 0, duration: 220, useNativeDriver: true,
    }).start();
  }, [showSort]);

  const calculateRatings = async () => {
    try {
      const allKeys = await AsyncStorage.getAllKeys();
      const ratingKeys = allKeys.filter((k) => k.startsWith('pooriwala_order_rating_'));
      if (ratingKeys.length === 0) return;
      const pairs = await AsyncStorage.multiGet(ratingKeys);
      const orderRatings: Record<string, number> = {};
      for (const [key, val] of pairs) {
        if (val) orderRatings[key.replace('pooriwala_order_rating_', '')] = parseInt(val, 10);
      }
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      const { data: orders } = await supabase
        .from('orders')
        .select('id, order_items(menu_item_id)')
        .eq('user_id', user.id);
      if (!orders || orders.length === 0) return;
      const sums: Record<string, number> = {};
      const counts: Record<string, number> = {};
      for (const order of orders) {
        const r = orderRatings[order.id];
        if (r !== undefined && order.order_items) {
          for (const oi of order.order_items) {
            if (oi.menu_item_id) {
              sums[oi.menu_item_id] = (sums[oi.menu_item_id] || 0) + r;
              counts[oi.menu_item_id] = (counts[oi.menu_item_id] || 0) + 1;
            }
          }
        }
      }
      const avgs: Record<string, string> = {};
      for (const id in sums) avgs[id] = (sums[id] / counts[id]).toFixed(1);
      setItemRatings(avgs);
    } catch (err) {
      console.error('Rating calc error:', err);
    }
  };

  const fetchFrequentItems = async (allItems: MenuItem[]) => {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      const { data } = await supabase.rpc('get_frequent_items', {
        p_user_id: user.id,
        p_limit: 6,
      });
      if (!data || data.length === 0) return;
      const idSet = new Set(data.map((r: any) => r.menu_item_id));
      const ordered = data
        .map((r: any) => allItems.find((m) => m.id === r.menu_item_id))
        .filter(Boolean) as MenuItem[];
      setFrequentItems(ordered);
    } catch (e) {
      console.error('Frequent items error:', e);
    }
  };

  const fetchData = async () => {
    const [menuRes, catRes, storeRes] = await Promise.all([
      supabase.from('menu_items').select('*').eq('is_available', true).order('name'),
      supabase.from('categories').select('*').eq('is_active', true).order('display_order'),
      supabase.from('store_settings').select('value').eq('key', 'store_open').single(),
    ]);
    const items = menuRes.data || [];
    if (items.length) setMenuItems(items);
    if (catRes.data) setCategories(catRes.data);
    if (storeRes.data) {
      setStoreOpen(storeRes.data.value);
      if (!storeRes.data.value) {
        Animated.spring(closedBannerAnim, { toValue: 1, useNativeDriver: true }).start();
      }
    }
    await Promise.all([calculateRatings(), fetchFrequentItems(items)]);
    setListKey((k) => k + 1);
  };

  useEffect(() => {
    fetchData();
    const ch = supabase
      .channel('menu-store-realtime')
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'store_settings', filter: 'key=eq.store_open' }, (p: any) => {
        if (p.new) setStoreOpen(p.new.value);
      })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, []);

  const onRefresh = async () => {
    setRefreshing(true);
    await fetchData();
    setRefreshing(false);
  };

  const handleCategoryPress = useCallback((catId: string | null) => {
    setSelectedCategory((prev) => (catId === prev ? null : catId));
    setListKey((k) => k + 1);
  }, []);

  const handleVegToggle = () => {
    Animated.sequence([
      Animated.timing(vegBtnScale, { toValue: 0.88, duration: 80, useNativeDriver: true }),
      Animated.spring(vegBtnScale, { toValue: 1, useNativeDriver: true }),
    ]).start();
    setVegOnly((v) => !v);
    setListKey((k) => k + 1);
  };

  const filteredItems = (() => {
    let list = menuItems.filter((item) => {
      const matchCat = !selectedCategory || item.category_id === selectedCategory;
      const matchSearch = !searchQuery ||
        item.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        item.description?.toLowerCase().includes(searchQuery.toLowerCase());
      const matchVeg = !vegOnly || (item.is_veg ?? true);
      return matchCat && matchSearch && matchVeg;
    });

    switch (sortOption) {
      case 'price_asc': list = [...list].sort((a, b) => a.price - b.price); break;
      case 'price_desc': list = [...list].sort((a, b) => b.price - a.price); break;
      case 'rating': list = [...list].sort((a, b) => {
        const ra = parseFloat(itemRatings[a.id] || '0');
        const rb = parseFloat(itemRatings[b.id] || '0');
        return rb - ra;
      }); break;
      case 'name': list = [...list].sort((a, b) => a.name.localeCompare(b.name)); break;
    }
    return list;
  })();

  const getCategoryCount = (catId: string) =>
    menuItems.filter((i) => i.category_id === catId && (!vegOnly || (i.is_veg ?? true))).length;

  const headerTranslate = headerAnim.interpolate({ inputRange: [0, 1], outputRange: [-20, 0] });
  const headerOpacity = headerAnim;

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      {/* Animated Header */}
      <Animated.View style={[styles.header, { opacity: headerOpacity, transform: [{ translateY: headerTranslate }] }]}>
        <View style={styles.headerTop}>
          <View>
            <Text style={styles.title}>🍽️ Food Menu</Text>
            <Text style={styles.subtitle}>
              {filteredItems.length} of {menuItems.length} items
              {vegOnly ? ' · 🌱 Veg Only' : ''}
            </Text>
          </View>
          <View style={styles.headerBadges}>
            <View style={styles.pureVegBadge}>
              <Text style={{ fontSize: 10 }}>🌱</Text>
              <Text style={styles.pureVegText}>100% VEG</Text>
            </View>
          </View>
        </View>

        {/* Search + Controls Row */}
        <View style={styles.controlsRow}>
          <Animated.View style={[styles.searchWrap, {
            borderColor: searchFocusAnim.interpolate({ inputRange: [0, 1], outputRange: ['#E9ECEF', Colors.primary] }),
          }]}>
            <Text style={styles.searchIcon}>🔍</Text>
            <TextInput
              style={styles.searchInput}
              placeholder="Search poori, sabzi, sweets..."
              placeholderTextColor="#A0A0A0"
              value={searchQuery}
              onChangeText={setSearchQuery}
              onFocus={() => Animated.timing(searchFocusAnim, { toValue: 1, duration: 200, useNativeDriver: false }).start()}
              onBlur={() => Animated.timing(searchFocusAnim, { toValue: 0, duration: 200, useNativeDriver: false }).start()}
            />
            {searchQuery.length > 0 && (
              <TouchableOpacity onPress={() => setSearchQuery('')} style={styles.clearBtn}>
                <Text style={styles.clearIcon}>✕</Text>
              </TouchableOpacity>
            )}
          </Animated.View>
        </View>

        {/* Filter Chips Row */}
        <View style={styles.chipsRow}>
          {/* Veg Toggle */}
          <Animated.View style={{ transform: [{ scale: vegBtnScale }] }}>
            <Pressable
              style={[styles.filterChip, vegOnly && styles.filterChipActive]}
              onPress={handleVegToggle}
            >
              <Text style={[styles.filterChipText, vegOnly && styles.filterChipTextActive]}>
                🌱 Veg
              </Text>
            </Pressable>
          </Animated.View>

          {/* Sort Button */}
          <Pressable
            style={[styles.filterChip, showSort && styles.filterChipActive]}
            onPress={() => setShowSort((s) => !s)}
          >
            <Text style={[styles.filterChipText, showSort && styles.filterChipTextActive]}>
              ⇅ Sort{sortOption !== 'default' ? `: ${SORT_LABELS[sortOption].split(' ').slice(1).join(' ')}` : ''}
            </Text>
          </Pressable>

          {/* Reset Filters */}
          {(vegOnly || sortOption !== 'default' || searchQuery || selectedCategory) && (
            <Pressable
              style={styles.resetChip}
              onPress={() => {
                setVegOnly(false);
                setSortOption('default');
                setSearchQuery('');
                setSelectedCategory(null);
                setListKey((k) => k + 1);
              }}
            >
              <Text style={styles.resetChipText}>✕ Reset</Text>
            </Pressable>
          )}
        </View>

        {/* Sort Panel */}
        {showSort && (
          <Animated.View style={[styles.sortPanel, {
            opacity: sortPanelAnim,
            transform: [{ scaleY: sortPanelAnim }],
          }]}>
            {(Object.keys(SORT_LABELS) as SortOption[]).map((opt) => (
              <Pressable
                key={opt}
                style={[styles.sortOption, sortOption === opt && styles.sortOptionActive]}
                onPress={() => { setSortOption(opt); setShowSort(false); setListKey((k) => k + 1); }}
              >
                <Text style={[styles.sortOptionText, sortOption === opt && styles.sortOptionTextActive]}>
                  {SORT_LABELS[opt]}
                </Text>
                {sortOption === opt && <Text style={{ color: Colors.primary }}>✓</Text>}
              </Pressable>
            ))}
          </Animated.View>
        )}
      </Animated.View>

      {/* Store Closed Banner */}
      {!storeOpen && (
        <Animated.View style={[styles.closedBanner, { transform: [{ scale: closedBannerAnim.interpolate({ inputRange: [0, 1], outputRange: [0.95, 1] }) }] }]}>
          <Text style={styles.closedBannerText}>⚠️ We're currently closed & not accepting orders</Text>
        </Animated.View>
      )}

      {/* Category Tabs */}
      <View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.categoryTabs}>
          <TouchableOpacity
            style={[styles.categoryTab, !selectedCategory && styles.categoryTabActive]}
            onPress={() => handleCategoryPress(null)}
            activeOpacity={0.7}
          >
            <Text style={[styles.categoryTabText, !selectedCategory && styles.categoryTabTextActive]}>🔥 All</Text>
            <View style={[styles.catCount, !selectedCategory && styles.catCountActive]}>
              <Text style={[styles.catCountText, !selectedCategory && styles.catCountTextActive]}>{menuItems.length}</Text>
            </View>
          </TouchableOpacity>
          {categories.map((cat) => {
            const isActive = selectedCategory === cat.id;
            const count = getCategoryCount(cat.id);
            return (
              <TouchableOpacity
                key={cat.id}
                style={[styles.categoryTab, isActive && styles.categoryTabActive]}
                onPress={() => handleCategoryPress(cat.id)}
                activeOpacity={0.7}
              >
                <Text style={[styles.categoryTabText, isActive && styles.categoryTabTextActive]}>
                  {cat.icon} {cat.name}
                </Text>
                <View style={[styles.catCount, isActive && styles.catCountActive]}>
                  <Text style={[styles.catCountText, isActive && styles.catCountTextActive]}>{count}</Text>
                </View>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {/* Results Header */}
      {(searchQuery || selectedCategory || vegOnly) && filteredItems.length > 0 && (
        <View style={styles.resultsBar}>
          <Text style={styles.resultsText}>
            {filteredItems.length} result{filteredItems.length !== 1 ? 's' : ''}
            {searchQuery ? ` for "${searchQuery}"` : ''}
          </Text>
        </View>
      )}

      {/* Menu Items */}
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.menuList}
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], { useNativeDriver: false })}
        scrollEventThrottle={16}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.primary} colors={[Colors.primary]} />}
      >
        {/* Frequently Ordered Section */}
        {frequentItems.length > 0 && !searchQuery && !selectedCategory && (
          <View style={styles.frequentSection}>
            <View style={styles.frequentHeader}>
              <View style={styles.frequentTitleRow}>
                <Text style={styles.frequentIcon}>🔁</Text>
                <View>
                  <Text style={styles.frequentTitle}>Your Favourites</Text>
                  <Text style={styles.frequentSub}>Items you order often</Text>
                </View>
              </View>
            </View>
            <FlatList
              data={frequentItems}
              horizontal
              showsHorizontalScrollIndicator={false}
              keyExtractor={(item) => `freq-${item.id}`}
              contentContainerStyle={styles.frequentList}
              renderItem={({ item, index }) => {
                const chipAnim = new Animated.Value(0);
                Animated.timing(chipAnim, { toValue: 1, duration: 350, delay: index * 60, useNativeDriver: true }).start();
                return (
                  <Animated.View style={{
                    opacity: chipAnim,
                    transform: [{ scale: chipAnim.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1] }) }],
                  }}>
                    <TouchableOpacity style={styles.freqChip} activeOpacity={0.8}>
                      <Image source={{ uri: item.image_url }} style={styles.freqChipImg} />
                      <View style={styles.freqChipInfo}>
                        <Text style={styles.freqChipName} numberOfLines={1}>{item.name}</Text>
                        <Text style={styles.freqChipPrice}>₹{item.price}</Text>
                      </View>
                      <View style={styles.freqChipVeg}>
                        <View style={[styles.vegDot, { backgroundColor: item.is_veg ? '#2E7D32' : '#C62828' }]} />
                      </View>
                    </TouchableOpacity>
                  </Animated.View>
                );
              }}
            />
          </View>
        )}

        {filteredItems.length === 0 ? (
          <View style={styles.emptyState}>
            <Text style={styles.emptyIcon}>{searchQuery ? '🔍' : '🍽️'}</Text>
            <Text style={styles.emptyTitle}>
              {searchQuery ? 'No matches found' : 'No items here'}
            </Text>
            <Text style={styles.emptySubtitle}>
              {searchQuery ? `Nothing matches "${searchQuery}". Try a different term.` : 'Try removing filters to see more items.'}
            </Text>
            {(searchQuery || vegOnly || sortOption !== 'default') && (
              <Pressable style={styles.emptyResetBtn} onPress={() => { setSearchQuery(''); setVegOnly(false); setSortOption('default'); }}>
                <Text style={styles.emptyResetText}>Clear Filters</Text>
              </Pressable>
            )}
          </View>
        ) : (
          <View style={styles.cardsFeed} key={listKey}>
            {filteredItems.map((item, index) => (
              <AnimatedCard
                key={`${item.id}-${listKey}`}
                item={item}
                index={index}
                rating={itemRatings[item.id]}
              />
            ))}
          </View>
        )}
        <View style={{ height: 140 }} />
      </ScrollView>

      <CartBar />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8F9FA' },
  header: {
    paddingHorizontal: Spacing.xl,
    paddingTop: Spacing.md,
    paddingBottom: Spacing.sm,
    backgroundColor: '#F8F9FA',
  },
  headerTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: Spacing.md,
  },
  title: { fontSize: 24, fontWeight: '800', color: Colors.onBackground, letterSpacing: -0.5 },
  subtitle: { fontSize: 12, color: Colors.outline, marginTop: 2, fontWeight: '500' },
  headerBadges: { flexDirection: 'row', gap: 8 },
  pureVegBadge: {
    backgroundColor: '#E8F5E9', paddingHorizontal: 10, paddingVertical: 5,
    borderRadius: Radius.full, flexDirection: 'row', alignItems: 'center', gap: 4,
    borderWidth: 1, borderColor: '#C8E6C9',
  },
  pureVegText: { fontSize: 10, fontWeight: '800', color: '#2E7D32', letterSpacing: 0.5 },
  controlsRow: { marginBottom: Spacing.sm },
  searchWrap: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: '#FFFFFF',
    borderRadius: Radius.xl, paddingHorizontal: 14, height: 46,
    borderWidth: 1.5, borderColor: '#E9ECEF',
    shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.04, shadowRadius: 8, elevation: 2,
  },
  searchIcon: { fontSize: 16, marginRight: 10 },
  searchInput: { flex: 1, fontSize: 14, color: Colors.onBackground, fontWeight: '500' },
  clearBtn: { padding: 4 },
  clearIcon: { fontSize: 14, color: '#ADB5BD', fontWeight: '700' },
  chipsRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap', marginBottom: 4 },
  filterChip: {
    paddingHorizontal: 14, paddingVertical: 7, borderRadius: Radius.full,
    backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E9ECEF',
  },
  filterChipActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  filterChipText: { fontSize: 12, fontWeight: '700', color: '#495057' },
  filterChipTextActive: { color: '#FFFFFF' },
  resetChip: {
    paddingHorizontal: 12, paddingVertical: 7, borderRadius: Radius.full,
    backgroundColor: '#FFEBEE', borderWidth: 1, borderColor: '#FFCDD2',
  },
  resetChipText: { fontSize: 12, fontWeight: '700', color: '#C62828' },
  sortPanel: {
    backgroundColor: '#FFFFFF', borderRadius: Radius.lg, borderWidth: 1, borderColor: '#E9ECEF',
    marginTop: 6, overflow: 'hidden',
    shadowColor: '#000', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.08, shadowRadius: 12, elevation: 4,
  },
  sortOption: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#F5F5F5',
  },
  sortOptionActive: { backgroundColor: '#FFF5F0' },
  sortOptionText: { fontSize: 14, fontWeight: '600', color: '#495057' },
  sortOptionTextActive: { color: Colors.primary, fontWeight: '700' },
  closedBanner: {
    backgroundColor: '#FFEBEE', borderColor: '#FFCDD2', borderWidth: 1,
    borderRadius: Radius.lg, padding: Spacing.md,
    marginHorizontal: Spacing.xl, marginBottom: Spacing.sm, alignItems: 'center',
  },
  closedBannerText: { color: '#C62828', fontWeight: '800', fontSize: 13, textAlign: 'center' },
  categoryTabs: { paddingHorizontal: Spacing.xl, paddingVertical: Spacing.sm, gap: 8 },
  categoryTab: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingHorizontal: 14, paddingVertical: 8, borderRadius: Radius.full,
    backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E9ECEF',
    shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.04, shadowRadius: 4, elevation: 1,
  },
  categoryTabActive: {
    backgroundColor: Colors.primary, borderColor: Colors.primary,
    shadowColor: Colors.primary, shadowOpacity: 0.25, elevation: 4,
  },
  categoryTabText: { fontSize: 13, fontWeight: '700', color: '#495057' },
  categoryTabTextActive: { color: '#FFFFFF' },
  catCount: {
    backgroundColor: '#F0F0F0', borderRadius: Radius.full,
    paddingHorizontal: 7, paddingVertical: 1, minWidth: 20, alignItems: 'center',
  },
  catCountActive: { backgroundColor: 'rgba(255,255,255,0.3)' },
  catCountText: { fontSize: 10, fontWeight: '800', color: '#666' },
  catCountTextActive: { color: '#FFFFFF' },
  resultsBar: {
    paddingHorizontal: Spacing.xl, paddingVertical: Spacing.xs,
    borderBottomWidth: 1, borderBottomColor: '#F0F0F0',
  },
  resultsText: { fontSize: 12, color: Colors.outline, fontWeight: '600' },
  menuList: { paddingHorizontal: Spacing.xl, paddingTop: Spacing.sm },
  cardsFeed: { gap: Spacing.xs },
  emptyState: { alignItems: 'center', justifyContent: 'center', paddingTop: 80, paddingHorizontal: Spacing.xl },
  emptyIcon: { fontSize: 60, marginBottom: Spacing.md },
  emptyTitle: { fontSize: 18, fontWeight: '800', color: Colors.onBackground },
  emptySubtitle: { fontSize: 13, color: Colors.outline, marginTop: 4, textAlign: 'center', lineHeight: 20 },
  emptyResetBtn: {
    marginTop: 20, backgroundColor: Colors.primary, paddingHorizontal: 24, paddingVertical: 10,
    borderRadius: Radius.full,
  },
  emptyResetText: { color: '#FFF', fontWeight: '800', fontSize: 14 },
  frequentSection: {
    backgroundColor: '#FFF8F5',
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: '#FFE0D4',
    marginBottom: Spacing.md,
    paddingTop: Spacing.md,
    overflow: 'hidden',
  },
  frequentHeader: { paddingHorizontal: Spacing.lg, marginBottom: Spacing.sm },
  frequentTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  frequentIcon: { fontSize: 22 },
  frequentTitle: { fontSize: 15, fontWeight: '800', color: Colors.onBackground },
  frequentSub: { fontSize: 11, color: Colors.outline, fontWeight: '500', marginTop: 1 },
  frequentList: { paddingHorizontal: Spacing.lg, paddingBottom: Spacing.md, gap: 10 },
  freqChip: {
    width: 120,
    backgroundColor: '#FFFFFF',
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: '#F0E6E0',
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
  },
  freqChipImg: { width: '100%', height: 72, backgroundColor: '#F5F5F5' },
  freqChipInfo: { padding: 8 },
  freqChipName: { fontSize: 11, fontWeight: '700', color: Colors.onBackground },
  freqChipPrice: { fontSize: 12, fontWeight: '800', color: Colors.primary, marginTop: 2 },
  freqChipVeg: { position: 'absolute', top: 6, right: 6, backgroundColor: '#FFF', borderRadius: 4, padding: 2 },
  vegDot: { width: 8, height: 8, borderRadius: 4 },
});
