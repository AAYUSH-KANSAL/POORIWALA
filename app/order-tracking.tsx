import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  RefreshControl,
  Platform,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { Colors, Radius, Spacing } from '../lib/theme';
import { supabase } from '../lib/supabase';
import { Order, OrderItem } from '../lib/types';
import OrderStatusTracker from '../components/OrderStatusTracker';

export default function OrderTrackingScreen() {
  const { orderId } = useLocalSearchParams<{ orderId: string }>();
  const [order, setOrder] = useState<Order | null>(null);
  const [orderItems, setOrderItems] = useState<OrderItem[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [hasLoaded, setHasLoaded] = useState(false);
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const bottomPad = Platform.OS === 'android' ? Math.max(insets.bottom, 8) : insets.bottom;

  const fetchOrder = async () => {
    if (!orderId) return;
    const [orderRes, itemsRes] = await Promise.all([
      supabase.from('orders').select('*').eq('id', orderId).maybeSingle(),
      supabase.from('order_items').select('*').eq('order_id', orderId),
    ]);
    setOrder(orderRes.data);
    if (itemsRes.data) setOrderItems(itemsRes.data);
    setHasLoaded(true);
  };

  useEffect(() => {
    fetchOrder();

    // Realtime subscription
    const channel = supabase
      .channel(`order-${orderId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'orders',
          filter: `id=eq.${orderId}`,
        },
        (payload) => {
          if (payload.eventType === 'DELETE') {
            setOrder(null);
          } else {
            setOrder(payload.new as Order);
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [orderId]);

  const onRefresh = async () => {
    setRefreshing(true);
    await fetchOrder();
    setRefreshing(false);
  };

  const formatDate = (dateStr: string) => {
    const d = new Date(dateStr);
    return d.toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  if (!hasLoaded) {
    return (
      <SafeAreaView style={styles.container} edges={['top']}>
        <View style={styles.loadingState}>
          <Text style={styles.loadingEmoji}>⏳</Text>
          <Text style={styles.loadingText}>Loading order...</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!order) {
    return (
      <SafeAreaView style={styles.container} edges={['top']}>
        <View style={styles.loadingState}>
          <Text style={styles.loadingEmoji}>❌</Text>
          <Text style={styles.loadingText}>Order not found or has been cancelled.</Text>
          <TouchableOpacity style={styles.backHomeBtn} onPress={() => router.replace('/(tabs)')}>
            <Text style={styles.backHomeBtnText}>Go to Home Screen</Text>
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
        <Text style={styles.headerTitle}>Order Tracking</Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.primary} />
        }
      >
        {/* Order ID Card */}
        <View style={styles.orderIdCard}>
          <View>
            <Text style={styles.orderLabel}>Order ID</Text>
            <Text style={styles.orderId}>#{order.id.slice(0, 8).toUpperCase()}</Text>
          </View>
          <View style={styles.etaBox}>
            <Text style={styles.etaLabel}>ETA</Text>
            <Text style={styles.etaValue}>{order.estimated_delivery_mins} min</Text>
          </View>
        </View>

        {/* Status Tracker */}
        <View style={styles.trackerCard}>
          <Text style={styles.cardTitle}>Order Status</Text>
          <OrderStatusTracker status={order.status} />
        </View>

        {/* Special Instructions */}
        {order.notes && order.notes.trim() !== '' ? (
          <View style={[styles.card, { backgroundColor: '#FFF9C4', borderColor: '#F57F17', borderWidth: 1 }]}>
            <Text style={[styles.cardTitle, { color: '#F57F17', marginBottom: 4 }]}>⚠️ Special Instructions</Text>
            <Text style={{ fontSize: 14, color: '#5D4037', fontWeight: '500' }}>"{order.notes}"</Text>
          </View>
        ) : null}

        {/* Order Items */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>🛒 Order Items</Text>
          {orderItems.map((item) => (
            <View key={item.id} style={styles.orderItemRow}>
              <View style={styles.orderItemLeft}>
                <View style={styles.qtyBadge}>
                  <Text style={styles.qtyBadgeText}>{item.quantity}x</Text>
                </View>
                <Text style={styles.orderItemName}>{item.item_name}</Text>
              </View>
              <Text style={styles.orderItemPrice}>₹{item.subtotal}</Text>
            </View>
          ))}
        </View>

        {/* Delivery Details */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>📍 Delivery Details</Text>
          <View style={styles.detailRow}>
            <Text style={styles.detailLabel}>Name</Text>
            <Text style={styles.detailValue}>{order.customer_name}</Text>
          </View>
          <View style={styles.detailRow}>
            <Text style={styles.detailLabel}>Phone</Text>
            <Text style={styles.detailValue}>{order.customer_phone}</Text>
          </View>
          <View style={styles.detailRow}>
            <Text style={styles.detailLabel}>Address</Text>
            <Text style={styles.detailValue}>{order.delivery_address}</Text>
          </View>
          <View style={styles.detailRow}>
            <Text style={styles.detailLabel}>Payment</Text>
            <Text style={styles.detailValue}>{order.payment_method.toUpperCase()}</Text>
          </View>
          <View style={styles.detailRow}>
            <Text style={styles.detailLabel}>Ordered At</Text>
            <Text style={styles.detailValue}>{formatDate(order.created_at)}</Text>
          </View>
        </View>

        {/* Bill */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>💰 Bill</Text>
          <View style={styles.billRow}>
            <Text style={styles.billLabel}>Subtotal</Text>
            <Text style={styles.billValue}>₹{order.subtotal}</Text>
          </View>
          <View style={styles.billRow}>
            <Text style={styles.billLabel}>Packaging Fee</Text>
            <Text style={[styles.billValue, (!order.packaging_charge || Number(order.packaging_charge) === 0) && { color: Colors.success }]}>
              {!order.packaging_charge || Number(order.packaging_charge) === 0 ? 'No' : `₹${order.packaging_charge}`}
            </Text>
          </View>
          <View style={styles.billRow}>
            <Text style={styles.billLabel}>Delivery</Text>
            <Text style={[styles.billValue, Number(order.delivery_charge) === 0 && { color: Colors.success }]}>
              {Number(order.delivery_charge) === 0 ? 'FREE' : `₹${order.delivery_charge}`}
            </Text>
          </View>
          <View style={[styles.billRow, styles.totalRow]}>
            <Text style={styles.totalLabel}>Total Paid</Text>
            <Text style={styles.totalValue}>₹{order.total}</Text>
          </View>
        </View>

        <View style={{ height: 40 + bottomPad }} />
      </ScrollView>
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

  // Order ID Card
  orderIdCard: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: Colors.primaryDark,
    borderRadius: Radius.xl,
    padding: Spacing.lg,
    marginBottom: Spacing.lg,
  },
  orderLabel: {
    fontSize: 12,
    color: Colors.primaryLight,
  },
  orderId: {
    fontSize: 20,
    fontWeight: '800',
    color: Colors.white,
  },
  etaBox: {
    backgroundColor: 'rgba(255,255,255,0.15)',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: Radius.lg,
    alignItems: 'center',
  },
  etaLabel: {
    fontSize: 10,
    color: Colors.primaryLight,
    fontWeight: '600',
  },
  etaValue: {
    fontSize: 18,
    fontWeight: '800',
    color: Colors.white,
  },

  // Cards
  trackerCard: {
    backgroundColor: Colors.white,
    borderRadius: Radius.xl,
    padding: Spacing.lg,
    marginBottom: Spacing.lg,
    shadowColor: Colors.shadowOrange,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 1,
    shadowRadius: 12,
    elevation: 3,
  },
  card: {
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
  cardTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: Colors.onBackground,
    marginBottom: Spacing.md,
  },

  // Order items
  orderItemRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 6,
  },
  orderItemLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  qtyBadge: {
    backgroundColor: Colors.primaryContainer,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: Radius.sm,
    marginRight: 8,
  },
  qtyBadgeText: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.primaryDark,
  },
  orderItemName: {
    fontSize: 14,
    color: Colors.onBackground,
    flex: 1,
  },
  orderItemPrice: {
    fontSize: 14,
    fontWeight: '600',
    color: Colors.primaryDark,
  },

  // Details
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 6,
  },
  detailLabel: {
    fontSize: 13,
    color: Colors.outline,
  },
  detailValue: {
    fontSize: 14,
    fontWeight: '600',
    color: Colors.onBackground,
    textAlign: 'right',
    flex: 1,
    marginLeft: 20,
  },

  // Bill
  billRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 6,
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

  // Loading
  loadingState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingEmoji: {
    fontSize: 48,
    marginBottom: 12,
  },
  loadingText: {
    fontSize: 16,
    color: Colors.onSurfaceVariant,
  },
  backHomeBtn: {
    backgroundColor: Colors.primary,
    borderRadius: Radius.full,
    paddingVertical: 12,
    paddingHorizontal: 24,
    marginTop: 20,
  },
  backHomeBtnText: {
    color: Colors.white,
    fontSize: 15,
    fontWeight: '700',
  },
});
