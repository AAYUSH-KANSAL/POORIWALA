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
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Colors, Radius, Spacing } from '../lib/theme';
import { useAppStore } from '../lib/store';
import { supabase } from '../lib/supabase';

export default function CheckoutScreen() {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'cod' | 'upi'>('cod');
  const [notes, setNotes] = useState('');
  const [loading, setLoading] = useState(false);

  const session = useAppStore((s) => s.session);
  const profile = useAppStore((s) => s.profile);
  const cart = useAppStore((s) => s.cart);
  const getCartTotal = useAppStore((s) => s.getCartTotal);
  const getDeliveryCharge = useAppStore((s) => s.getDeliveryCharge);
  const getPackagingCharge = useAppStore((s) => s.getPackagingCharge);
  const getGrandTotal = useAppStore((s) => s.getGrandTotal);
  const clearCart = useAppStore((s) => s.clearCart);
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const bottomPad = Platform.OS === 'android' ? Math.max(insets.bottom, 8) : insets.bottom;

  // Pre-fill from profile
  React.useEffect(() => {
    if (profile) {
      if (profile.full_name) setName(profile.full_name);
      if (profile.phone) setPhone(profile.phone);
      if (profile.address) setAddress(profile.address);
    }
  }, [profile]);

  const handlePlaceOrder = async () => {
    if (!name || !phone || !address) {
      Alert.alert('Missing Info', 'Please fill in name, phone, and address');
      return;
    }

    if (!session) {
      Alert.alert('Login Required', 'Please login to place an order', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Login', onPress: () => router.push('/?openAuth=true' as any) },
      ]);
      return;
    }

    setLoading(true);

    try {
      // Check if store is open
      const { data: storeSettings, error: storeError } = await supabase
        .from('store_settings')
        .select('value')
        .eq('key', 'store_open')
        .single();

      if (storeError) {
        console.error('Failed to load store status:', storeError);
      } else if (storeSettings && !storeSettings.value) {
        Alert.alert(
          'Store Closed 😴',
          'Sorry, we are currently not accepting new orders. Please check back later!'
        );
        setLoading(false);
        return;
      }

      // Check menu item availability first
      const itemIds = cart.map((c) => c.menuItem.id);
      const { data: currentItems, error: itemsCheckError } = await supabase
        .from('menu_items')
        .select('id, name, is_available')
        .in('id', itemIds);

      if (itemsCheckError) throw itemsCheckError;

      const unavailableItems = cart.filter((cartItem) => {
        const dbItem = currentItems?.find((i) => i.id === cartItem.menuItem.id);
        return !dbItem || !dbItem.is_available;
      });

      if (unavailableItems.length > 0) {
        const itemNames = unavailableItems.map((ui) => ui.menuItem.name).join(', ');
        Alert.alert(
          'Product Not Available',
          `Sorry, the following item(s) are currently not available: ${itemNames}. Please update your cart to proceed.`
        );
        setLoading(false);
        return;
      }

      const subtotal = getCartTotal();
      const deliveryCharge = getDeliveryCharge();
      const packagingCharge = getPackagingCharge();
      const total = getGrandTotal();

      // Create order
      const { data: order, error: orderError } = await supabase
        .from('orders')
        .insert({
          user_id: session.user.id,
          customer_name: name,
          customer_phone: phone,
          delivery_address: address,
          payment_method: paymentMethod,
          subtotal,
          delivery_charge: deliveryCharge,
          packaging_charge: packagingCharge,
          total,
          notes: notes || null,
          status: 'received',
          estimated_delivery_mins: 30,
        })
        .select()
        .single();

      if (orderError) throw orderError;

      // Create order items
      const orderItems = cart.map((cartItem) => ({
        order_id: order.id,
        menu_item_id: cartItem.menuItem.id,
        item_name: cartItem.menuItem.name,
        item_price: cartItem.menuItem.price,
        quantity: cartItem.quantity,
        subtotal: cartItem.menuItem.price * cartItem.quantity,
      }));

      const { error: itemsError } = await supabase
        .from('order_items')
        .insert(orderItems);

      if (itemsError) throw itemsError;

      // Update profile address if not set
      if (profile && !profile.address) {
        await supabase
          .from('profiles')
          .update({ address, phone })
          .eq('id', session.user.id);
      }

      clearCart();

      Alert.alert(
        '🎉 Order Placed!',
        `Your order #${order.id.slice(0, 8).toUpperCase()} has been received. Estimated delivery: 30 mins.`,
        [
          {
            text: 'Track Order',
            onPress: () =>
              router.replace({ pathname: '/order-tracking', params: { orderId: order.id } }),
          },
        ]
      );
    } catch (error: any) {
      Alert.alert('Error', error.message || 'Failed to place order');
    }

    setLoading(false);
  };

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={{ flex: 1 }}
      >
        {/* Header */}
        <View style={styles.headerRow}>
          <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
            <Text style={styles.backBtnText}>←</Text>
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Checkout</Text>
          <View style={{ width: 40 }} />
        </View>

        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          {/* Delivery Details */}
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>📍 Delivery Details</Text>

            <Text style={styles.inputLabel}>Full Name *</Text>
            <TextInput
              style={styles.input}
              placeholder="Your name"
              placeholderTextColor={Colors.outline}
              value={name}
              onChangeText={setName}
            />

            <Text style={styles.inputLabel}>Phone Number *</Text>
            <TextInput
              style={styles.input}
              placeholder="+91 98765 43210"
              placeholderTextColor={Colors.outline}
              value={phone}
              onChangeText={setPhone}
              keyboardType="phone-pad"
            />

            <Text style={styles.inputLabel}>Delivery Address *</Text>
            <TextInput
              style={[styles.input, styles.textArea]}
              placeholder="House no, street, landmark, city..."
              placeholderTextColor={Colors.outline}
              value={address}
              onChangeText={setAddress}
              multiline
              numberOfLines={3}
            />

            <Text style={styles.inputLabel}>Special Instructions (Optional)</Text>
            <TextInput
              style={styles.input}
              placeholder="Extra spicy, no onion, etc."
              placeholderTextColor={Colors.outline}
              value={notes}
              onChangeText={setNotes}
            />
          </View>

          {/* Payment Method */}
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>💳 Payment Method</Text>

            <TouchableOpacity
              style={[styles.paymentOption, paymentMethod === 'cod' && styles.paymentOptionActive]}
              onPress={() => setPaymentMethod('cod')}
            >
              <View style={styles.paymentLeft}>
                <Text style={styles.paymentIcon}>💵</Text>
                <View>
                  <Text style={styles.paymentTitle}>Cash on Delivery</Text>
                  <Text style={styles.paymentSubtitle}>Pay when you receive</Text>
                </View>
              </View>
              <View
                style={[styles.radio, paymentMethod === 'cod' && styles.radioActive]}
              >
                {paymentMethod === 'cod' && <View style={styles.radioInner} />}
              </View>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.paymentOption, paymentMethod === 'upi' && styles.paymentOptionActive]}
              onPress={() => setPaymentMethod('upi')}
            >
              <View style={styles.paymentLeft}>
                <Text style={styles.paymentIcon}>📱</Text>
                <View>
                  <Text style={styles.paymentTitle}>UPI Payment</Text>
                  <Text style={styles.paymentSubtitle}>GPay, PhonePe, Paytm</Text>
                </View>
              </View>
              <View
                style={[styles.radio, paymentMethod === 'upi' && styles.radioActive]}
              >
                {paymentMethod === 'upi' && <View style={styles.radioInner} />}
              </View>
            </TouchableOpacity>
          </View>

          {/* Order Summary */}
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>📋 Order Summary</Text>
            {cart.map((cartItem) => (
              <View key={cartItem.menuItem.id} style={styles.summaryRow}>
                <Text style={styles.summaryItem}>
                  {cartItem.quantity}x {cartItem.menuItem.name}
                </Text>
                <Text style={styles.summaryPrice}>
                  ₹{(cartItem.menuItem.price * cartItem.quantity).toFixed(0)}
                </Text>
              </View>
            ))}
            <View style={styles.summaryDivider} />
            <View style={styles.summaryRow}>
              <Text style={styles.summaryLabel}>Subtotal</Text>
              <Text style={styles.summaryValue}>₹{getCartTotal().toFixed(0)}</Text>
            </View>
            <View style={styles.summaryRow}>
              <Text style={styles.summaryLabel}>Packaging fee</Text>
              <Text style={[styles.summaryValue, getPackagingCharge() === 0 && { color: Colors.success }]}>
                {getPackagingCharge() === 0 ? 'No' : `₹${getPackagingCharge().toFixed(0)}`}
              </Text>
            </View>
            <View style={styles.summaryRow}>
              <Text style={styles.summaryLabel}>Delivery</Text>
              <Text style={[styles.summaryValue, getDeliveryCharge() === 0 && { color: Colors.success }]}>
                {getDeliveryCharge() === 0 ? 'FREE' : `₹${getDeliveryCharge()}`}
              </Text>
            </View>
            <View style={[styles.summaryRow, styles.grandTotalRow]}>
              <Text style={styles.grandTotalLabel}>Total to Pay</Text>
              <Text style={styles.grandTotalValue}>₹{getGrandTotal().toFixed(0)}</Text>
            </View>
          </View>

          <View style={{ height: 20 }} />
        </ScrollView>

        {/* Place Order Button */}
        <View style={[styles.bottomBar, { paddingBottom: Spacing.lg + bottomPad }]}>
          <TouchableOpacity
            style={[styles.placeOrderBtn, loading && { opacity: 0.6 }]}
            onPress={handlePlaceOrder}
            disabled={loading}
          >
            <Text style={styles.placeOrderText}>
              {loading ? 'Placing Order...' : `Place Order • ₹${getGrandTotal().toFixed(0)}`}
            </Text>
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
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
  scrollContent: {
    paddingHorizontal: Spacing.xl,
  },
  section: {
    backgroundColor: Colors.white,
    borderRadius: Radius.xl,
    padding: Spacing.lg,
    marginBottom: Spacing.lg,
    shadowColor: Colors.shadowDark,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 1,
    shadowRadius: 8,
    elevation: 2,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: Colors.onBackground,
    marginBottom: Spacing.lg,
  },
  inputLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: Colors.onSurfaceVariant,
    marginBottom: 6,
    marginLeft: 4,
  },
  input: {
    backgroundColor: Colors.surfaceContainer,
    borderRadius: Radius.lg,
    paddingHorizontal: Spacing.lg,
    paddingVertical: 12,
    fontSize: 15,
    color: Colors.onBackground,
    marginBottom: Spacing.md,
  },
  textArea: {
    minHeight: 80,
    textAlignVertical: 'top',
  },

  // Payment
  paymentOption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: Spacing.md,
    borderRadius: Radius.lg,
    borderWidth: 1.5,
    borderColor: Colors.outlineVariant,
    marginBottom: Spacing.md,
  },
  paymentOptionActive: {
    borderColor: Colors.primary,
    backgroundColor: Colors.primaryContainer + '40',
  },
  paymentLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  paymentIcon: {
    fontSize: 28,
  },
  paymentTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: Colors.onBackground,
  },
  paymentSubtitle: {
    fontSize: 12,
    color: Colors.onSurfaceVariant,
  },
  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: Colors.outline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioActive: {
    borderColor: Colors.primary,
  },
  radioInner: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: Colors.primary,
  },

  // Summary
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  summaryItem: {
    fontSize: 14,
    color: Colors.onSurfaceVariant,
  },
  summaryPrice: {
    fontSize: 14,
    fontWeight: '600',
    color: Colors.onBackground,
  },
  summaryDivider: {
    height: 1,
    backgroundColor: Colors.surfaceContainer,
    marginVertical: Spacing.md,
  },
  summaryLabel: {
    fontSize: 14,
    color: Colors.onSurfaceVariant,
  },
  summaryValue: {
    fontSize: 14,
    fontWeight: '600',
    color: Colors.onBackground,
  },
  grandTotalRow: {
    borderTopWidth: 1,
    borderTopColor: Colors.surfaceContainer,
    paddingTop: Spacing.md,
    marginTop: Spacing.sm,
    marginBottom: 0,
  },
  grandTotalLabel: {
    fontSize: 17,
    fontWeight: '700',
    color: Colors.onBackground,
  },
  grandTotalValue: {
    fontSize: 22,
    fontWeight: '800',
    color: Colors.primaryDark,
  },

  // Bottom bar
  bottomBar: {
    paddingHorizontal: Spacing.xl,
    paddingVertical: Spacing.lg,
    backgroundColor: Colors.white,
    borderTopWidth: 1,
    borderTopColor: Colors.surfaceContainer,
  },
  placeOrderBtn: {
    backgroundColor: Colors.primary,
    borderRadius: Radius.full,
    paddingVertical: 16,
    alignItems: 'center',
    shadowColor: Colors.primary,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.3,
    shadowRadius: 12,
    elevation: 6,
  },
  placeOrderText: {
    color: Colors.white,
    fontSize: 17,
    fontWeight: '700',
  },
});
