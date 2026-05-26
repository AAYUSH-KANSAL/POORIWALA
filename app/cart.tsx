import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  Image,
  Alert,
  Platform,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Colors, Radius, Spacing } from '../lib/theme';
import { useAppStore } from '../lib/store';
import { supabase } from '../lib/supabase';

export default function CartScreen() {
  const cart = useAppStore((s) => s.cart);
  const updateQuantity = useAppStore((s) => s.updateQuantity);
  const removeFromCart = useAppStore((s) => s.removeFromCart);
  const clearCart = useAppStore((s) => s.clearCart);
  const getCartTotal = useAppStore((s) => s.getCartTotal);
  const getDeliveryCharge = useAppStore((s) => s.getDeliveryCharge);
  const getPackagingCharge = useAppStore((s) => s.getPackagingCharge);
  const getGrandTotal = useAppStore((s) => s.getGrandTotal);
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const bottomPad = Platform.OS === 'android' ? Math.max(insets.bottom, 8) : insets.bottom;
  const [unavailableIds, setUnavailableIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (cart.length === 0) return;
    const ids = cart.map(ci => ci.menuItem.id);
    supabase
      .from('menu_items')
      .select('id, is_available')
      .in('id', ids)
      .then(({ data }) => {
        if (data) {
          const set = new Set(data.filter(i => !i.is_available).map(i => i.id));
          setUnavailableIds(set);
        }
      });
  }, [cart]);

  const subtotal = getCartTotal();
  const deliveryCharge = getDeliveryCharge();
  const packagingCharge = getPackagingCharge();
  const grandTotal = getGrandTotal();

  if (cart.length === 0) {
    return (
      <SafeAreaView style={styles.container} edges={['top']}>
        <View style={styles.headerRow}>
          <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
            <Text style={styles.backBtnText}>←</Text>
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Your Cart</Text>
          <View style={{ width: 40 }} />
        </View>
        <View style={styles.emptyState}>
          <Text style={styles.emptyIcon}>🛒</Text>
          <Text style={styles.emptyTitle}>Cart is empty</Text>
          <Text style={styles.emptySubtitle}>Add some delicious food items!</Text>
          <TouchableOpacity style={styles.browseBtn} onPress={() => router.back()}>
            <Text style={styles.browseBtnText}>Browse Menu</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      {/* Header */}
      <View style={styles.headerRow}>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
          <Text style={styles.backBtnText}>←</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Your Cart ({cart.length})</Text>
        <TouchableOpacity onPress={clearCart}>
          <Text style={styles.clearText}>Clear</Text>
        </TouchableOpacity>
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
        {/* Cart Items */}
        {cart.map((cartItem) => {
          const isUnavailable = unavailableIds.has(cartItem.menuItem.id);
          return (
            <View key={cartItem.menuItem.id} style={[styles.cartItem, isUnavailable && styles.cartItemUnavailable]}>
              <View style={{ position: 'relative' }}>
                <Image source={{ uri: cartItem.menuItem.image_url }} style={[styles.itemImage, isUnavailable && { opacity: 0.45 }]} />
                {isUnavailable && (
                  <View style={styles.unavailableBadge}>
                    <Text style={styles.unavailableBadgeText}>UNAVAILABLE</Text>
                  </View>
                )}
              </View>
              <View style={styles.itemContent}>
                <Text style={[styles.itemName, isUnavailable && { color: '#999' }]}>{cartItem.menuItem.name}</Text>
                {isUnavailable
                  ? <Text style={styles.unavailableNote}>⚠️ This item is currently not available</Text>
                  : <Text style={styles.itemPrice}>₹{cartItem.menuItem.price}</Text>
                }
                <View style={styles.quantityControl}>
                  <TouchableOpacity style={styles.qtyBtn} onPress={() => updateQuantity(cartItem.menuItem.id, cartItem.quantity - 1)}>
                    <Text style={styles.qtyBtnText}>−</Text>
                  </TouchableOpacity>
                  <Text style={styles.qtyText}>{cartItem.quantity}</Text>
                  <TouchableOpacity style={styles.qtyBtn} onPress={() => updateQuantity(cartItem.menuItem.id, cartItem.quantity + 1)} disabled={isUnavailable}>
                    <Text style={styles.qtyBtnText}>+</Text>
                  </TouchableOpacity>
                </View>
              </View>
              <View style={styles.itemRight}>
                <Text style={[styles.itemSubtotal, isUnavailable && { color: '#BBB' }]}>
                  ₹{(cartItem.menuItem.price * cartItem.quantity).toFixed(0)}
                </Text>
                <TouchableOpacity onPress={() => removeFromCart(cartItem.menuItem.id)}>
                  <Text style={styles.removeText}>Remove</Text>
                </TouchableOpacity>
              </View>
            </View>
          );
        })}

        {/* Free delivery banner */}
        {subtotal < 299 && (
          <View style={styles.freeDeliveryBanner}>
            <Text style={styles.freeDeliveryText}>
              🛵 Add ₹{(299 - subtotal).toFixed(0)} more for FREE delivery!
            </Text>
          </View>
        )}
        {subtotal >= 299 && (
          <View style={styles.freeDeliverySuccess}>
            <Text style={styles.freeDeliverySuccessText}>🎉 You've unlocked FREE delivery!</Text>
          </View>
        )}

        {/* Bill Summary */}
        <View style={styles.billCard}>
          <Text style={styles.billTitle}>Bill Summary</Text>
          <View style={styles.billRow}>
            <Text style={styles.billLabel}>Item Total</Text>
            <Text style={styles.billValue}>₹{subtotal.toFixed(0)}</Text>
          </View>
          <View style={styles.billRow}>
            <Text style={styles.billLabel}>Delivery Charge</Text>
            <Text
              style={[styles.billValue, deliveryCharge === 0 && styles.freeText]}
            >
              {deliveryCharge === 0 ? 'FREE' : `₹${deliveryCharge}`}
            </Text>
          </View>
          {packagingCharge > 0 && (
            <View style={styles.billRow}>
              <Text style={styles.billLabel}>Packaging Fee</Text>
              <Text style={styles.billValue}>₹{packagingCharge.toFixed(0)}</Text>
            </View>
          )}
          <View style={[styles.billRow, styles.totalRow]}>
            <Text style={styles.totalLabel}>Grand Total</Text>
            <Text style={styles.totalValue}>₹{grandTotal.toFixed(0)}</Text>
          </View>
        </View>

        <View style={{ height: 20 }} />
      </ScrollView>

      {/* Checkout Button */}
      <View style={[styles.checkoutBar, { paddingBottom: Spacing.lg + bottomPad }]}>
        {unavailableIds.size > 0 && (
          <View style={styles.unavailableWarning}>
            <Text style={styles.unavailableWarningText}>
              ⚠️ {unavailableIds.size} item{unavailableIds.size > 1 ? 's are' : ' is'} unavailable. Remove them to checkout.
            </Text>
          </View>
        )}
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <View>
            <Text style={styles.checkoutTotal}>₹{grandTotal.toFixed(0)}</Text>
            <Text style={styles.checkoutItems}>{cart.length} items</Text>
          </View>
          <TouchableOpacity
            style={[styles.checkoutBtn, unavailableIds.size > 0 && { backgroundColor: '#CCC', elevation: 0 }]}
            disabled={unavailableIds.size > 0}
            onPress={async () => {
              const { data, error } = await supabase
                .from('store_settings').select('value').eq('key', 'store_open').single();
              if (error) { console.error(error); return; }
              if (data && !data.value) {
                Alert.alert('Store Closed 😴', 'We are not accepting orders right now.');
                return;
              }
              router.push('/checkout');
            }}
          >
            <Text style={styles.checkoutBtnText}>Proceed to Checkout →</Text>
          </TouchableOpacity>
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.xl,
    paddingVertical: Spacing.md,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Colors.surfaceContainerHigh,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backBtnText: {
    fontSize: 20,
    color: Colors.onBackground,
    fontWeight: '600',
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: Colors.onBackground,
  },
  clearText: {
    fontSize: 14,
    color: Colors.error,
    fontWeight: '600',
  },
  scrollContent: {
    paddingHorizontal: Spacing.xl,
  },

  // Cart Items
  cartItem: {
    flexDirection: 'row',
    backgroundColor: Colors.white,
    borderRadius: Radius.xl,
    padding: Spacing.md,
    marginBottom: Spacing.md,
    shadowColor: Colors.shadowOrange,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 1,
    shadowRadius: 8,
    elevation: 2,
  },
  itemImage: {
    width: 80,
    height: 80,
    borderRadius: Radius.lg,
  },
  itemContent: {
    flex: 1,
    marginLeft: Spacing.md,
    justifyContent: 'space-between',
  },
  itemName: {
    fontSize: 15,
    fontWeight: '700',
    color: Colors.onBackground,
  },
  itemPrice: {
    fontSize: 13,
    color: Colors.onSurfaceVariant,
  },
  quantityControl: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.primaryContainer,
    borderRadius: Radius.full,
    alignSelf: 'flex-start',
    paddingHorizontal: 4,
  },
  qtyBtn: {
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  qtyBtnText: {
    fontSize: 18,
    fontWeight: '700',
    color: Colors.primaryDark,
  },
  qtyText: {
    fontSize: 14,
    fontWeight: '700',
    color: Colors.primaryDark,
    marginHorizontal: 8,
  },
  itemRight: {
    alignItems: 'flex-end',
    justifyContent: 'space-between',
  },
  itemSubtotal: {
    fontSize: 16,
    fontWeight: '800',
    color: Colors.primaryDark,
  },
  removeText: {
    fontSize: 11,
    color: Colors.error,
    fontWeight: '600',
  },
  cartItemUnavailable: {
    borderWidth: 1.5,
    borderColor: '#FFCDD2',
    backgroundColor: '#FFF8F8',
  },
  unavailableBadge: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: 'rgba(198,40,40,0.82)',
    paddingVertical: 3,
    alignItems: 'center',
  },
  unavailableBadgeText: {
    color: '#FFF',
    fontSize: 8,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  unavailableNote: {
    fontSize: 11,
    color: '#C62828',
    fontWeight: '600',
    marginBottom: 4,
  },
  unavailableWarning: {
    backgroundColor: '#FFEBEE',
    borderRadius: Radius.md,
    padding: 8,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: '#FFCDD2',
  },
  unavailableWarningText: {
    color: '#C62828',
    fontSize: 12,
    fontWeight: '700',
    textAlign: 'center',
  },

  // Delivery banners
  freeDeliveryBanner: {
    backgroundColor: Colors.secondary + '20',
    borderRadius: Radius.lg,
    padding: Spacing.md,
    marginBottom: Spacing.lg,
    alignItems: 'center',
  },
  freeDeliveryText: {
    fontSize: 13,
    fontWeight: '600',
    color: Colors.secondaryDark,
  },
  freeDeliverySuccess: {
    backgroundColor: Colors.successLight,
    borderRadius: Radius.lg,
    padding: Spacing.md,
    marginBottom: Spacing.lg,
    alignItems: 'center',
  },
  freeDeliverySuccessText: {
    fontSize: 13,
    fontWeight: '600',
    color: Colors.success,
  },

  // Bill
  billCard: {
    backgroundColor: Colors.white,
    borderRadius: Radius.xl,
    padding: Spacing.lg,
    shadowColor: Colors.shadowDark,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 1,
    shadowRadius: 8,
    elevation: 2,
  },
  billTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: Colors.onBackground,
    marginBottom: Spacing.md,
  },
  billRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: Spacing.sm,
  },
  billLabel: {
    fontSize: 14,
    color: Colors.onSurfaceVariant,
  },
  billValue: {
    fontSize: 14,
    fontWeight: '600',
    color: Colors.onBackground,
  },
  freeText: {
    color: Colors.success,
    fontWeight: '700',
  },
  totalRow: {
    borderTopWidth: 1,
    borderTopColor: Colors.surfaceContainer,
    paddingTop: Spacing.md,
    marginTop: Spacing.sm,
    marginBottom: 0,
  },
  totalLabel: {
    fontSize: 16,
    fontWeight: '700',
    color: Colors.onBackground,
  },
  totalValue: {
    fontSize: 20,
    fontWeight: '800',
    color: Colors.primaryDark,
  },

  // Checkout bar
  checkoutBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.xl,
    paddingVertical: Spacing.lg,
    backgroundColor: Colors.white,
    borderTopWidth: 1,
    borderTopColor: Colors.surfaceContainer,
  },
  checkoutTotal: {
    fontSize: 22,
    fontWeight: '800',
    color: Colors.primaryDark,
  },
  checkoutItems: {
    fontSize: 12,
    color: Colors.onSurfaceVariant,
  },
  checkoutBtn: {
    backgroundColor: Colors.primary,
    paddingHorizontal: 24,
    paddingVertical: 14,
    borderRadius: Radius.full,
    shadowColor: Colors.primary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 10,
    elevation: 6,
  },
  checkoutBtnText: {
    color: Colors.white,
    fontSize: 15,
    fontWeight: '700',
  },

  // Empty
  emptyState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 80,
  },
  emptyIcon: {
    fontSize: 64,
    marginBottom: 16,
  },
  emptyTitle: {
    fontSize: 22,
    fontWeight: '700',
    color: Colors.onBackground,
  },
  emptySubtitle: {
    fontSize: 14,
    color: Colors.onSurfaceVariant,
    marginTop: 4,
    marginBottom: 24,
  },
  browseBtn: {
    backgroundColor: Colors.primary,
    paddingHorizontal: 32,
    paddingVertical: 14,
    borderRadius: Radius.full,
  },
  browseBtnText: {
    color: Colors.white,
    fontSize: 16,
    fontWeight: '700',
  },
});
