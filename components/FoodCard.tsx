import React from 'react';
import {
  View,
  Text,
  Image,
  TouchableOpacity,
  StyleSheet,
  Animated,
  Alert,
} from 'react-native';
import { Colors, Radius, Spacing } from '../lib/theme';
import { MenuItem } from '../lib/types';
import { useAppStore } from '../lib/store';
import { supabase } from '../lib/supabase';

interface FoodCardProps {
  item: MenuItem;
  variant?: 'horizontal' | 'vertical';
  onPress?: () => void;
  rating?: string;
}

export default function FoodCard({ item, variant = 'vertical', onPress, rating }: FoodCardProps) {
  const addToCart = useAppStore((s) => s.addToCart);
  const cart = useAppStore((s) => s.cart);
  const updateQuantity = useAppStore((s) => s.updateQuantity);
  const scaleAnim = React.useRef(new Animated.Value(1)).current;



  const cartItem = cart.find((c) => c.menuItem.id === item.id);
  const quantity = cartItem?.quantity || 0;

  const isSoldOut = item.stock_limit !== undefined && item.stock_limit !== null && item.stock_limit <= 0;

  const handleAdd = async () => {
    if (isSoldOut) {
      Alert.alert('Sold Out 😭', 'Sorry, this item is sold out for today!');
      return;
    }

    const { data } = await supabase
      .from('store_settings')
      .select('value')
      .eq('key', 'store_open')
      .single();

    if (data && !data.value) {
      Alert.alert(
        'Store Closed 😴',
        'Sorry, we are currently not accepting new orders. Please check back later!'
      );
      return;
    }

    Animated.sequence([
      Animated.sequence([
        Animated.timing(scaleAnim, {
          toValue: 0.92,
          duration: 80,
          useNativeDriver: true,
        }),
        Animated.timing(scaleAnim, {
          toValue: 1,
          duration: 80,
          useNativeDriver: true,
        }),
      ])
    ]).start();
    addToCart(item);
  };

  const handleUpdateQuantity = async (newQty: number) => {
    if (newQty > quantity) {
      if (item.stock_limit !== undefined && item.stock_limit !== null && newQty > item.stock_limit) {
        Alert.alert(
          'Limit Reached 📊',
          `Sorry, we only have ${item.stock_limit} portions of this item available today!`
        );
        return;
      }

      const { data } = await supabase
        .from('store_settings')
        .select('value')
        .eq('key', 'store_open')
        .single();

      if (data && !data.value) {
        Alert.alert(
          'Store Closed 😴',
          'Sorry, we are currently not accepting new orders. Please check back later!'
        );
        return;
      }
    }
    updateQuantity(item.id, newQty);
  };

  if (variant === 'horizontal') {
    return (
      <Animated.View style={[styles.hCard, { transform: [{ scale: scaleAnim }] }]}>
        <TouchableOpacity style={styles.hCardInner} onPress={onPress} activeOpacity={0.85}>
          <Image source={{ uri: item.image_url }} style={styles.hImage} />
          <View style={styles.hContent}>
            <View style={styles.badges}>
              <View style={[styles.vegBadge, { borderColor: (item.is_veg ?? true) ? '#2E7D32' : '#C62828' }]}>
                <View style={[styles.vegDot, { backgroundColor: (item.is_veg ?? true) ? '#2E7D32' : '#C62828' }]} />
              </View>
              {item.is_bestseller && (
                <View style={styles.bestsellerBadge}>
                  <Text style={styles.bestsellerText}>★ Bestseller</Text>
                </View>
              )}
              {rating ? (
                <View style={styles.ratingBadge}>
                  <Text style={styles.ratingTextBadge}>⭐ {rating}</Text>
                </View>
              ) : null}
            </View>
            <Text style={styles.hName} numberOfLines={1}>{item.name}</Text>
            <Text style={styles.hDesc} numberOfLines={2}>{item.description}</Text>
            <View style={styles.hBottom}>
              <Text style={styles.price}>₹{item.price}</Text>
              {isSoldOut ? (
                <View style={[styles.addBtn, { backgroundColor: '#ECEFF1' }]}>
                  <Text style={[styles.addBtnText, { color: '#90A4AE' }]}>SOLD OUT</Text>
                </View>
              ) : quantity === 0 ? (
                <TouchableOpacity style={styles.addBtn} onPress={handleAdd}>
                  <Text style={styles.addBtnText}>ADD +</Text>
                </TouchableOpacity>
              ) : (
                <View style={styles.quantityRow}>
                  <TouchableOpacity
                    style={styles.qtyBtn}
                    onPress={() => handleUpdateQuantity(quantity - 1)}
                  >
                    <Text style={styles.qtyBtnText}>−</Text>
                  </TouchableOpacity>
                  <Text style={styles.qtyText}>{quantity}</Text>
                  <TouchableOpacity
                    style={styles.qtyBtn}
                    onPress={() => handleUpdateQuantity(quantity + 1)}
                  >
                    <Text style={styles.qtyBtnText}>+</Text>
                  </TouchableOpacity>
                </View>
              )}
            </View>
          </View>
        </TouchableOpacity>
      </Animated.View>
    );
  }

  return (
    <Animated.View style={[styles.vCard, { transform: [{ scale: scaleAnim }] }]}>
      <TouchableOpacity onPress={onPress} activeOpacity={0.85}>
        <Image source={{ uri: item.image_url }} style={styles.vImage} />
        {item.is_todays_special && (
          <View style={styles.specialTag}>
            <Text style={styles.specialText}>🔥 Today's Special</Text>
          </View>
        )}
        <View style={styles.vContent}>
          <View style={styles.badges}>
            <View style={[styles.vegBadge, { borderColor: (item.is_veg ?? true) ? '#2E7D32' : '#C62828' }]}>
              <View style={[styles.vegDot, { backgroundColor: (item.is_veg ?? true) ? '#2E7D32' : '#C62828' }]} />
            </View>
            {item.is_bestseller && (
              <View style={styles.bestsellerBadge}>
                <Text style={styles.bestsellerText}>★ Best</Text>
              </View>
            )}
            {rating ? (
              <View style={styles.ratingBadge}>
                <Text style={styles.ratingTextBadge}>⭐ {rating}</Text>
              </View>
            ) : null}
          </View>
          <Text style={styles.vName} numberOfLines={1}>{item.name}</Text>
          <Text style={styles.vDesc} numberOfLines={2}>{item.description}</Text>
          <View style={styles.vBottom}>
            <Text style={styles.price}>₹{item.price}</Text>
            <View style={styles.prepTime}>
              <Text style={styles.prepTimeText}>⏱ {item.prep_time_mins}m</Text>
            </View>
          </View>
          {isSoldOut ? (
            <View style={[styles.addBtnFull, { backgroundColor: '#ECEFF1' }]}>
              <Text style={[styles.addBtnText, { color: '#90A4AE' }]}>SOLD OUT</Text>
            </View>
          ) : quantity === 0 ? (
            <TouchableOpacity style={styles.addBtnFull} onPress={handleAdd}>
              <Text style={styles.addBtnText}>ADD +</Text>
            </TouchableOpacity>
          ) : (
            <View style={styles.quantityRowFull}>
              <TouchableOpacity
                style={styles.qtyBtnLg}
                onPress={() => handleUpdateQuantity(quantity - 1)}
              >
                <Text style={styles.qtyBtnText}>−</Text>
              </TouchableOpacity>
              <Text style={styles.qtyTextLg}>{quantity}</Text>
              <TouchableOpacity
                style={styles.qtyBtnLg}
                onPress={() => handleUpdateQuantity(quantity + 1)}
              >
                <Text style={styles.qtyBtnText}>+</Text>
              </TouchableOpacity>
            </View>
          )}
        </View>
      </TouchableOpacity>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  // Vertical card
  vCard: {
    width: 180,
    backgroundColor: Colors.white,
    borderRadius: Radius.xl,
    marginRight: Spacing.lg,
    shadowColor: Colors.primary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 16,
    elevation: 4,
    overflow: 'hidden',
  },
  vImage: {
    width: '100%',
    height: 130,
    borderTopLeftRadius: Radius.xl,
    borderTopRightRadius: Radius.xl,
  },
  specialTag: {
    position: 'absolute',
    top: 8,
    left: 8,
    backgroundColor: Colors.primary,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radius.full,
  },
  specialText: {
    color: Colors.white,
    fontSize: 10,
    fontWeight: '700',
  },
  vContent: {
    padding: Spacing.md,
  },
  vName: {
    fontSize: 15,
    fontWeight: '700',
    color: Colors.onBackground,
    marginBottom: 2,
  },
  vDesc: {
    fontSize: 11,
    color: Colors.onSurfaceVariant,
    lineHeight: 15,
    marginBottom: 8,
  },
  vBottom: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  prepTime: {
    backgroundColor: Colors.surfaceContainer,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: Radius.sm,
  },
  prepTimeText: {
    fontSize: 10,
    color: Colors.onSurfaceVariant,
    fontWeight: '500',
  },

  // Horizontal card
  hCard: {
    backgroundColor: Colors.white,
    borderRadius: Radius.xl,
    marginBottom: Spacing.md,
    shadowColor: Colors.primary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.06,
    shadowRadius: 12,
    elevation: 3,
    overflow: 'hidden',
  },
  hCardInner: {
    flexDirection: 'row',
    padding: Spacing.md,
  },
  hImage: {
    width: 100,
    height: 100,
    borderRadius: Radius.lg,
  },
  hContent: {
    flex: 1,
    marginLeft: Spacing.md,
    justifyContent: 'space-between',
  },
  hName: {
    fontSize: 16,
    fontWeight: '700',
    color: Colors.onBackground,
    marginBottom: 2,
  },
  hDesc: {
    fontSize: 12,
    color: Colors.onSurfaceVariant,
    lineHeight: 16,
    marginBottom: 6,
  },
  hBottom: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },

  // Shared
  badges: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
    gap: 6,
  },
  vegBadge: {
    width: 16,
    height: 16,
    borderWidth: 1.5,
    borderColor: '#2E7D32',
    borderRadius: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  vegDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  bestsellerBadge: {
    backgroundColor: Colors.secondary,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: Radius.full,
  },
  bestsellerText: {
    fontSize: 9,
    fontWeight: '700',
    color: Colors.secondaryDark,
  },
  price: {
    fontSize: 18,
    fontWeight: '800',
    color: Colors.primaryDark,
  },
  addBtn: {
    backgroundColor: Colors.primary,
    paddingHorizontal: 16,
    paddingVertical: 7,
    borderRadius: Radius.full,
  },
  addBtnFull: {
    backgroundColor: Colors.primary,
    paddingVertical: 8,
    borderRadius: Radius.full,
    alignItems: 'center',
  },
  addBtnText: {
    color: Colors.white,
    fontSize: 13,
    fontWeight: '700',
  },
  quantityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.primary,
    borderRadius: Radius.full,
    paddingHorizontal: 4,
  },
  quantityRowFull: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.primary,
    borderRadius: Radius.full,
    paddingVertical: 2,
  },
  qtyBtn: {
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  qtyBtnLg: {
    width: 36,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  qtyBtnText: {
    color: Colors.white,
    fontSize: 18,
    fontWeight: '700',
  },
  qtyText: {
    color: Colors.white,
    fontSize: 14,
    fontWeight: '700',
    marginHorizontal: 8,
  },
  qtyTextLg: {
    color: Colors.white,
    fontSize: 16,
    fontWeight: '700',
    marginHorizontal: 16,
  },
  ratingBadge: {
    backgroundColor: '#FFFDE7',
    borderColor: '#FFF176',
    borderWidth: 1,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: Radius.full,
  },
  ratingTextBadge: {
    fontSize: 9.5,
    fontWeight: '800',
    color: '#F57F17',
  },
});
