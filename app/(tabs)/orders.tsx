import React, { useEffect, useState, useCallback } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  RefreshControl,
  TextInput,
  Modal,
  Platform,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Colors, Radius, Spacing } from '../../lib/theme';
import { supabase } from '../../lib/supabase';
import { Order } from '../../lib/types';
import { useAppStore } from '../../lib/store';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';

export default function OrdersScreen() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const session = useAppStore((s) => s.session);
  const router = useRouter();

  // Advanced Filtering States
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'delivered' | 'cancelled'>('all');
  const [selectedDate, setSelectedDate] = useState<string>('all');
  const [calendarVisible, setCalendarVisible] = useState(false);
  const [currentCalendarMonth, setCurrentCalendarMonth] = useState(new Date().getMonth());
  const [currentCalendarYear, setCurrentCalendarYear] = useState(new Date().getFullYear());
  const [generatingPdfId, setGeneratingPdfId] = useState<string | null>(null);
  const [reorderingId, setReorderingId] = useState<string | null>(null);
  const [cancellingOrderId, setCancellingOrderId] = useState<string | null>(null);
  const [ratings, setRatings] = useState<Record<string, number>>({});

  const addToCart = useAppStore((s) => s.addToCart);
  const updateQuantity = useAppStore((s) => s.updateQuantity);
  const clearCart = useAppStore((s) => s.clearCart);

  // Fetch ratings from AsyncStorage
  const loadRatings = useCallback(async () => {
    try {
      const allKeys = await AsyncStorage.getAllKeys();
      const ratingKeys = allKeys.filter((key) => key.startsWith('pooriwala_order_rating_'));
      if (ratingKeys.length === 0) return;
      
      const pairs = await AsyncStorage.multiGet(ratingKeys);
      const newRatings: Record<string, number> = {};
      for (const [key, val] of pairs) {
        if (val) {
          const orderId = key.replace('pooriwala_order_rating_', '');
          newRatings[orderId] = parseInt(val, 10);
        }
      }
      setRatings(newRatings);
    } catch (err) {
      console.error('Error loading ratings:', err);
    }
  }, []);

  useEffect(() => {
    loadRatings();
  }, [loadRatings]);

  // Handle saving rating
  const saveRating = async (orderId: string, value: number) => {
    try {
      await AsyncStorage.setItem(`pooriwala_order_rating_${orderId}`, value.toString());
      setRatings((prev) => ({ ...prev, [orderId]: value }));
    } catch (err) {
      console.error('Error saving rating:', err);
    }
  };

  // Handle self-service cancellation
  const handleCancelOrder = async (orderId: string) => {
    Alert.alert(
      'Cancel Feast? 😢',
      'Are you sure you want to cancel this order? This action cannot be undone.',
      [
        { text: 'No, Keep Feast', style: 'cancel' },
        {
          text: 'Yes, Cancel',
          style: 'destructive',
          onPress: async () => {
            setCancellingOrderId(orderId);
            try {
              const { error } = await supabase
                .from('orders')
                .update({ status: 'cancelled' })
                .eq('id', orderId);

              if (error) {
                Alert.alert('Cancellation Failed', error.message || 'Could not cancel the order.');
                return;
              }

              Alert.alert('Order Cancelled 🛑', 'Your order was successfully cancelled.');
              await fetchOrders();
            } catch (err) {
              console.error('Cancel order error:', err);
              Alert.alert('Cancellation Failed', 'An unexpected error occurred.');
            } finally {
              setCancellingOrderId(null);
            }
          }
        }
      ]
    );
  };

  const handleReorder = async (order: Order) => {
    if (!order.order_items || order.order_items.length === 0) return;
    setReorderingId(order.id);
    try {
      const { data: menuItems, error } = await supabase
        .from('menu_items')
        .select('*');

      if (error || !menuItems) {
        Alert.alert('Reorder Failed', 'Could not retrieve menu details. Please check your connection.');
        return;
      }

      clearCart();

      let unavailableItemsCount = 0;
      let addedItemsCount = 0;

      for (const item of order.order_items) {
        const liveItem = menuItems.find((m) => m.id === item.menu_item_id);
        if (liveItem && liveItem.is_available) {
          addToCart(liveItem);
          updateQuantity(liveItem.id, item.quantity);
          addedItemsCount++;
        } else {
          unavailableItemsCount++;
        }
      }

      if (addedItemsCount > 0) {
        if (unavailableItemsCount > 0) {
          Alert.alert(
            'Feast Loaded! 🛒',
            `Added matching items to cart. Note: ${unavailableItemsCount} item(s) are currently sold out or unavailable.`,
            [
              { text: 'Keep Browsing', style: 'cancel' },
              { text: 'Go to Cart', onPress: () => router.push('/cart' as any), style: 'default' }
            ]
          );
        } else {
          Alert.alert(
            'Feast Loaded! 🛒',
            'All items from this past order have been successfully added to your cart.',
            [
              { text: 'Keep Browsing', style: 'cancel' },
              { text: 'Go to Cart', onPress: () => router.push('/cart' as any), style: 'default' }
            ]
          );
        }
      } else {
        Alert.alert('Sold Out 💔', 'All items in this past order are currently unavailable for reordering.');
      }
    } catch (err) {
      console.error('Reorder error:', err);
      Alert.alert('Reorder Failed', 'An error occurred while restoring items to your cart.');
    } finally {
      setReorderingId(null);
    }
  };

  // Print PDF action
  const exportOrderPdf = async (order: Order) => {
    setGeneratingPdfId(order.id);
    try {
      const itemsHtml = order.order_items
        ?.map(
          (item) => `
          <tr>
            <td style="padding: 10px; border-bottom: 1px solid #EEEEEE; font-size: 14px; color: #333333;">🟢 ${item.item_name}</td>
            <td style="padding: 10px; border-bottom: 1px solid #EEEEEE; text-align: center; font-size: 14px; color: #333333;">${item.quantity}</td>
            <td style="padding: 10px; border-bottom: 1px solid #EEEEEE; text-align: right; font-size: 14px; color: #333333;">₹${item.item_price}</td>
            <td style="padding: 10px; border-bottom: 1px solid #EEEEEE; text-align: right; font-weight: bold; font-size: 14px; color: #333333;">₹${Number(item.item_price) * item.quantity}</td>
          </tr>
        `
        )
        .join('') || '';

      const htmlContent = `
        <!DOCTYPE html>
        <html>
        <head>
          <meta charset="utf-8">
          <title>PooriWala Bill Receipt</title>
          <style>
            body {
              font-family: 'Helvetica Neue', Helvetica, Arial, sans-serif;
              margin: 40px;
              color: #333;
            }
            .header {
              text-align: center;
              margin-bottom: 30px;
              border-bottom: 3px solid #FF6B35;
              padding-bottom: 20px;
            }
            .logo-text {
              font-size: 28px;
              font-weight: 800;
              color: #FF6B35;
              margin: 0;
            }
            .sub-logo {
              font-size: 12px;
              color: #2E7D32;
              font-weight: bold;
              letter-spacing: 1px;
              margin-top: 4px;
            }
            .bill-details {
              display: table;
              width: 100%;
              margin-bottom: 30px;
            }
            .bill-col {
              display: table-cell;
              width: 50%;
              vertical-align: top;
            }
            .col-title {
              font-size: 11px;
              color: #777777;
              font-weight: bold;
              text-transform: uppercase;
              margin-bottom: 6px;
            }
            .col-value {
              font-size: 14px;
              line-height: 1.5;
            }
            table {
              width: 100%;
              border-collapse: collapse;
              margin-bottom: 30px;
            }
            th {
              background-color: #F8F9FA;
              color: #FF6B35;
              padding: 12px 10px;
              text-align: left;
              font-size: 12px;
              font-weight: bold;
              border-bottom: 2px solid #EEEEEE;
            }
            .totals-container {
              float: right;
              width: 300px;
              margin-top: 20px;
            }
            .total-row {
              display: flex;
              justify-content: space-between;
              padding: 6px 0;
              font-size: 14px;
            }
            .grand-total-row {
              display: flex;
              justify-content: space-between;
              padding: 12px 0;
              font-size: 18px;
              font-weight: 800;
              border-top: 2px solid #FF6B35;
              color: #FF6B35;
              margin-top: 8px;
            }
            .footer {
              margin-top: 100px;
              text-align: center;
              border-top: 1px dashed #CCCCCC;
              padding-top: 20px;
              font-size: 13px;
              color: #777777;
            }
          </style>
        </head>
        <body>
          <div class="header">
            <h1 class="logo-text">PooriWala</h1>
            <div class="sub-logo">🌱 PURE VEG DELICACIES</div>
          </div>

          <div class="bill-details">
            <div class="bill-col">
              <div class="col-title">Bill To</div>
              <div class="col-value" style="font-weight: bold;">👤 ${order.customer_name}</div>
              <div class="col-value">📞 ${order.customer_phone}</div>
              <div class="col-value">📍 ${order.delivery_address}</div>
            </div>
            <div class="bill-col" style="text-align: right;">
              <div class="col-title">Order Details</div>
              <div class="col-value"><strong>Order ID:</strong> #PW-${order.id.slice(0, 8).toUpperCase()}</div>
              <div class="col-value"><strong>Date:</strong> ${formatDate(order.created_at)}</div>
              <div class="col-value"><strong>Payment Method:</strong> ${order.payment_method.toUpperCase()}</div>
            </div>
          </div>

          ${order.notes ? `
          <div style="background-color: #FFF9C4; border-left: 4px solid #FF6B35; padding: 10px 15px; margin-bottom: 25px; border-radius: 4px; font-size: 14px; color: #5D4037; font-weight: 500;">
            <strong>⚠️ Special Instructions:</strong> "${order.notes}"
          </div>
          ` : ''}

          <table>
            <thead>
              <tr>
                <th style="width: 50%;">Item Description</th>
                <th style="width: 15%; text-align: center;">Qty</th>
                <th style="width: 15%; text-align: right;">Rate</th>
                <th style="width: 20%; text-align: right;">Amount</th>
              </tr>
            </thead>
            <tbody>
              ${itemsHtml}
            </tbody>
          </table>

          <div class="totals-container">
            <div class="total-row">
              <span style="color: #777777;">Subtotal</span>
              <strong>₹${order.subtotal}</strong>
            </div>
            <div class="total-row">
              <span style="color: #777777;">Packaging Fee</span>
              <strong>${!order.packaging_charge || Number(order.packaging_charge) === 0 ? 'No' : '₹' + order.packaging_charge}</strong>
            </div>
            <div class="total-row">
              <span style="color: #777777;">Delivery Charge</span>
              <strong>₹${order.delivery_charge}</strong>
            </div>
            <div class="grand-total-row">
              <span>Total Paid</span>
              <span>₹${order.total}</span>
            </div>
          </div>

          <div style="clear: both;"></div>

          <div class="footer">
            <p>Thank you for ordering from <strong>PooriWala</strong>! 🌱</p>
            <p>For support or feedback, please contact us at support@pooriwala.com</p>
          </div>
        </body>
        </html>
      `;

      const { uri } = await Print.printToFileAsync({ html: htmlContent });
      await Sharing.shareAsync(uri, { UTI: '.pdf', mimeType: 'application/pdf', dialogTitle: `PW-Bill-${order.id.slice(0, 8)}` });
    } catch (error) {
      console.error('Failed to export PDF:', error);
      Alert.alert('Export Failed', 'An error occurred while generating the PDF receipt.');
    } finally {
      setGeneratingPdfId(null);
    }
  };

  const handlePrevMonth = () => {
    if (currentCalendarMonth === 0) {
      setCurrentCalendarMonth(11);
      setCurrentCalendarYear(currentCalendarYear - 1);
    } else {
      setCurrentCalendarMonth(currentCalendarMonth - 1);
    }
  };

  const handleNextMonth = () => {
    if (currentCalendarMonth === 11) {
      setCurrentCalendarMonth(0);
      setCurrentCalendarYear(currentCalendarYear + 1);
    } else {
      setCurrentCalendarMonth(currentCalendarMonth + 1);
    }
  };

  const renderCalendarDays = () => {
    const year = currentCalendarYear;
    const month = currentCalendarMonth;
    
    const totalDays = new Date(year, month + 1, 0).getDate();
    const firstDayIndex = new Date(year, month, 1).getDay();
    
    const days = [];
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    
    for (let i = 0; i < firstDayIndex; i++) {
      days.push(<View key={`empty-${i}`} style={styles.calendarDayCellEmpty} />);
    }
    
    for (let dayNum = 1; dayNum <= totalDays; dayNum++) {
      const dateObj = new Date(year, month, dayNum);
      const dateVal = dateObj.toDateString();
      const isFuture = dateObj.getTime() > todayStart.getTime();
      
      const isSelected = selectedDate === 'today' 
        ? dateVal === new Date().toDateString()
        : selectedDate === 'yesterday'
          ? (() => {
              const yesterday = new Date();
              yesterday.setDate(yesterday.getDate() - 1);
              return dateVal === yesterday.toDateString();
            })()
          : selectedDate === dateVal;

      const isToday = dateVal === new Date().toDateString();

      days.push(
        <TouchableOpacity
          key={`day-${dayNum}`}
          style={[
            styles.calendarDayCell,
            isSelected && styles.calendarDayCellSelected,
            isToday && !isSelected && styles.calendarDayCellToday,
            isFuture && styles.calendarDayCellDisabled
          ]}
          disabled={isFuture}
          onPress={() => {
            setSelectedDate(dateVal);
            setCalendarVisible(false);
          }}
        >
          <Text style={[
            styles.calendarDayText,
            isSelected && styles.calendarDayTextSelected,
            isToday && !isSelected && styles.calendarDayTextToday,
            isFuture && styles.calendarDayTextDisabled
          ]}>
            {dayNum}
          </Text>
        </TouchableOpacity>
      );
    }
    return days;
  };

  // Dynamic Filtration cascades
  const dateFilteredOrders = orders.filter((order) => {
    if (selectedDate === 'all') return true;
    const orderDate = new Date(order.created_at).toDateString();
    if (selectedDate === 'today') {
      return orderDate === new Date().toDateString();
    }
    if (selectedDate === 'yesterday') {
      const yesterday = new Date();
      yesterday.setDate(yesterday.getDate() - 1);
      return orderDate === yesterday.toDateString();
    }
    return orderDate === selectedDate;
  });

  const statusFilteredOrders = dateFilteredOrders.filter((order) => {
    if (statusFilter === 'all') return true;
    if (statusFilter === 'active') {
      return ['received', 'preparing', 'packed', 'out_for_delivery'].includes(order.status);
    }
    return order.status === statusFilter;
  });

  const finalFilteredOrders = statusFilteredOrders.filter((order) => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return true;
    if (order.id.toLowerCase().includes(query) || `pw-${order.id.slice(0, 8)}`.toLowerCase().includes(query)) {
      return true;
    }
    if (order.order_items) {
      return order.order_items.some((item) => item.item_name.toLowerCase().includes(query));
    }
    return false;
  });

  const fetchOrders = useCallback(async () => {
    if (!session) return;
    const { data } = await supabase
      .from('orders')
      .select('*, order_items(*)')
      .eq('user_id', session.user.id)
      .order('created_at', { ascending: false });
    if (data) setOrders(data);
  }, [session]);

  useEffect(() => {
    fetchOrders();

    // Realtime subscription
    if (session) {
      const channel = supabase
        .channel('orders-changes')
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'orders',
            filter: `user_id=eq.${session.user.id}`,
          },
          () => {
            fetchOrders();
          }
        )
        .subscribe();

      return () => {
        supabase.removeChannel(channel);
      };
    }
  }, [session, fetchOrders]);

  const onRefresh = async () => {
    setRefreshing(true);
    await fetchOrders();
    setRefreshing(false);
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'received': return '#1E88E5'; // Blue
      case 'preparing': return '#FB8C00'; // Amber/Orange
      case 'packed': return '#9C27B0'; // Purple
      case 'out_for_delivery': return '#FDD835'; // Yellow
      case 'delivered': return '#4CAF50'; // Green
      case 'cancelled': return '#E53935'; // Red
      default: return Colors.outline;
    }
  };

  const getStatusLabel = (status: string) => {
    switch (status) {
      case 'received': return 'Order Placed';
      case 'preparing': return 'Preparing';
      case 'packed': return 'Packed & Ready';
      case 'out_for_delivery': return 'Out for Delivery';
      case 'delivered': return 'Delivered';
      case 'cancelled': return 'Cancelled';
      default: return status;
    }
  };

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'received': return '📋';
      case 'preparing': return '👨‍🍳';
      case 'packed': return '📦';
      case 'out_for_delivery': return '🛵';
      case 'delivered': return '✅';
      case 'cancelled': return '❌';
      default: return '📋';
    }
  };

  const formatDate = (dateStr: string) => {
    const d = new Date(dateStr);
    return d.toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const isActiveStatus = (status: string) => {
    return ['received', 'preparing', 'packed', 'out_for_delivery'].includes(status);
  };

  const renderStatusTimeline = (currentStatus: string) => {
    const stages = [
      { key: 'received', label: 'Placed', emoji: '📋' },
      { key: 'preparing', label: 'Cooking', emoji: '🍳' },
      { key: 'packed', label: 'Packed', emoji: '📦' },
      { key: 'out_for_delivery', label: 'On Way', emoji: '🛵' },
    ];

    const getStageIndex = (st: string) => {
      if (st === 'received') return 0;
      if (st === 'preparing') return 1;
      if (st === 'packed') return 2;
      if (st === 'out_for_delivery') return 3;
      if (st === 'delivered') return 4;
      return -1;
    };

    const currentIndex = getStageIndex(currentStatus);
    if (currentIndex === -1 || currentStatus === 'cancelled' || currentStatus === 'delivered') {
      return null;
    }

    return (
      <View style={styles.timelineContainer}>
        <View style={styles.timelineTrackLine}>
          <View 
            style={[
              styles.timelineTrackLineFilled, 
              { width: `${(currentIndex / 3) * 100}%` }
            ]} 
          />
        </View>
        <View style={styles.timelineStepsRow}>
          {stages.map((stage, idx) => {
            const isCompleted = idx < currentIndex;
            const isActive = idx === currentIndex;
            return (
              <View key={stage.key} style={styles.timelineStepColumn}>
                <View 
                  style={[
                    styles.timelineStepDot,
                    isCompleted && styles.timelineStepDotCompleted,
                    isActive && styles.timelineStepDotActive
                  ]}
                >
                  <Text style={styles.timelineStepEmoji}>{stage.emoji}</Text>
                </View>
                <Text 
                  style={[
                    styles.timelineStepLabel,
                    (isCompleted || isActive) && styles.timelineStepLabelActive
                  ]}
                >
                  {stage.label}
                </Text>
              </View>
            );
          })}
        </View>
      </View>
    );
  };

  const renderRatingContainer = (order: Order) => {
    if (order.status !== 'delivered') return null;

    const orderRating = ratings[order.id];

    return (
      <View style={styles.ratingBox}>
        {orderRating ? (
          <View style={styles.ratingContent}>
            <Text style={styles.ratingText}>You rated this feast: </Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
              {Array.from({ length: 5 }).map((_, idx) => (
                <Text key={idx} style={{ fontSize: 13, color: '#FFB300' }}>
                  {idx < orderRating ? '★' : '☆'}
                </Text>
              ))}
            </View>
            <Text style={styles.ratingBadge}>Reviewed 🌟</Text>
          </View>
        ) : (
          <View style={styles.ratingContentCol}>
            <Text style={styles.ratingPromptText}>How was your Poori feast? 😋</Text>
            <View style={styles.starsRow}>
              {Array.from({ length: 5 }).map((_, idx) => {
                const starVal = idx + 1;
                return (
                  <TouchableOpacity
                    key={idx}
                    onPress={() => saveRating(order.id, starVal)}
                    style={styles.starTouchable}
                    activeOpacity={0.7}
                  >
                    <Text style={styles.starIconBig}>⭐</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        )}
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      {/* Header */}
      <View style={styles.header}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <View>
            <Text style={styles.title}>My Orders</Text>
            <Text style={styles.subtitle}>
              {finalFilteredOrders.length === orders.length
                ? `${orders.length} historical records found`
                : `Showing ${finalFilteredOrders.length} of ${orders.length} matches`}
            </Text>
          </View>
          <View style={styles.badgeContainer}>
            <Text style={styles.badgeText}>🛵 HOT & FRESH</Text>
          </View>
        </View>

        {/* Search Bar */}
        <View style={styles.searchContainer}>
          <Text style={styles.searchIconEmoji}>🔍</Text>
          <TextInput
            style={styles.searchInput}
            placeholder="Search by Order ID or dish name..."
            placeholderTextColor="#ADB5BD"
            value={searchQuery}
            onChangeText={setSearchQuery}
            clearButtonMode="while-editing"
          />
        </View>

        {/* Status Category Filter Row */}
        <View style={styles.filtersWrapper}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.filtersContent}
          >
            {[
              { key: 'all', label: 'All Orders', icon: '📋' },
              { key: 'active', label: 'Active Queue', icon: '⚡' },
              { key: 'delivered', label: 'Delivered', icon: '✅' },
              { key: 'cancelled', label: 'Cancelled', icon: '❌' },
            ].map((item) => {
              const isSel = statusFilter === item.key;
              return (
                <TouchableOpacity
                  key={item.key}
                  style={[styles.filterPill, isSel && styles.filterPillSelected]}
                  onPress={() => setStatusFilter(item.key as any)}
                  activeOpacity={0.8}
                >
                  <Text style={styles.filterPillIcon}>{item.icon}</Text>
                  <Text style={[styles.filterPillText, isSel && styles.filterPillTextSelected]}>
                    {item.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>

        {/* Date Filter Row */}
        <View style={styles.dateFiltersWrapper}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.dateFiltersContent}
          >
            {[
              { key: 'all', label: 'All Dates', icon: '📅' },
              { key: 'today', label: 'Today', icon: '☀️' },
              { key: 'yesterday', label: 'Yesterday', icon: '🌙' },
            ].map((item) => {
              const isSel = selectedDate === item.key;
              return (
                <TouchableOpacity
                  key={item.key}
                  style={[styles.datePill, isSel && styles.datePillSelected]}
                  onPress={() => setSelectedDate(item.key)}
                  activeOpacity={0.8}
                >
                  <Text style={styles.datePillIcon}>{item.icon}</Text>
                  <Text style={[styles.datePillText, isSel && styles.datePillTextSelected]}>
                    {item.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
            
            {/* Custom Date Picker button */}
            <TouchableOpacity
              style={[
                styles.datePill,
                selectedDate !== 'all' && selectedDate !== 'today' && selectedDate !== 'yesterday' && styles.datePillSelected
              ]}
              onPress={() => setCalendarVisible(true)}
              activeOpacity={0.8}
            >
              <Text style={styles.datePillIcon}>🗓️</Text>
              <Text style={[
                styles.datePillText,
                selectedDate !== 'all' && selectedDate !== 'today' && selectedDate !== 'yesterday' && styles.datePillTextSelected
              ]}>
                {selectedDate !== 'all' && selectedDate !== 'today' && selectedDate !== 'yesterday'
                  ? new Date(selectedDate).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
                  : 'Select Date...'}
              </Text>
            </TouchableOpacity>
          </ScrollView>
        </View>
      </View>

      {/* Orders List scroll area */}
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.list}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.primary} />
        }
      >
        {orders.length > 0 && (
          <View style={styles.statsContainer}>
            <View style={styles.statsCard}>
              <View style={styles.statBox}>
                <Text style={styles.statEmoji}>🍽️</Text>
                <View>
                  <Text style={styles.statVal}>{orders.length}</Text>
                  <Text style={styles.statLbl}>Total Feasts</Text>
                </View>
              </View>
              <View style={styles.statDivider} />
              <View style={styles.statBox}>
                <Text style={styles.statEmoji}>💰</Text>
                <View>
                  <Text style={styles.statVal}>₹{orders.reduce((sum, o) => sum + o.total, 0)}</Text>
                  <Text style={styles.statLbl}>Total Spent</Text>
                </View>
              </View>
              <View style={styles.statDivider} />
              <View style={styles.statBox}>
                {orders.filter((o) => isActiveStatus(o.status)).length > 0 ? (
                  <>
                    <Text style={styles.statEmoji}>🛵</Text>
                    <View>
                      <Text style={styles.statVal}>
                        {orders.filter((o) => isActiveStatus(o.status)).length}
                      </Text>
                      <Text style={styles.statLbl}>Active Queue</Text>
                    </View>
                  </>
                ) : (
                  <>
                    <Text style={styles.statEmoji}>🎁</Text>
                    <View>
                      <Text style={styles.statVal}>
                        ₹{orders.filter((o) => Number(o.delivery_charge) === 0).length * 30}
                      </Text>
                      <Text style={styles.statLbl}>Total Saved</Text>
                    </View>
                  </>
                )}
              </View>
            </View>
          </View>
        )}

        {orders.length === 0 ? (
          <View style={styles.emptyState}>
            <Text style={styles.emptyIcon}>🛒</Text>
            <Text style={styles.emptyTitle}>No orders yet</Text>
            <Text style={styles.emptySubtitle}>Place your first premium Poori feast today!</Text>
            <TouchableOpacity style={styles.orderBtn} onPress={() => router.push('/menu' as any)}>
              <Text style={styles.orderBtnText}>View Delicacies Menu</Text>
            </TouchableOpacity>
          </View>
        ) : finalFilteredOrders.length === 0 ? (
          <View style={styles.emptyState}>
            <Text style={styles.emptyIcon}>🔍</Text>
            <Text style={styles.emptyTitle}>No matches found</Text>
            <Text style={styles.emptySubtitle}>Try adjusting your search query or active filters.</Text>
            <TouchableOpacity
              style={styles.orderBtn}
              onPress={() => {
                setSearchQuery('');
                setStatusFilter('all');
                setSelectedDate('all');
              }}
            >
              <Text style={styles.orderBtnText}>Clear All Filters</Text>
            </TouchableOpacity>
          </View>
        ) : (
          finalFilteredOrders.map((order) => (
            <View key={order.id} style={styles.orderCard}>
              
              {/* Order Info Bar */}
              <View style={styles.orderTop}>
                <View style={styles.orderIdRow}>
                  <Text style={styles.orderId}>#PW-{order.id.slice(0, 8).toUpperCase()}</Text>
                  <Text style={styles.orderDate}>{formatDate(order.created_at)}</Text>
                </View>
                
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: Spacing.sm }}>
                  <View style={[styles.statusBadge, { backgroundColor: getStatusColor(order.status) + '12' }]}>
                    <Text style={styles.statusIcon}>{getStatusIcon(order.status)}</Text>
                    <Text style={[styles.statusText, { color: getStatusColor(order.status) }]}>
                      {getStatusLabel(order.status)}
                    </Text>
                  </View>
                  <Text style={styles.orderTotal}>₹{order.total}</Text>
                </View>
              </View>

              {/* Ordered Items list */}
              {order.order_items && order.order_items.length > 0 ? (
                <View style={styles.itemsList}>
                  {order.order_items.map((item) => (
                    <View key={item.id} style={styles.itemRow}>
                      <Text style={styles.itemName} numberOfLines={1}>
                        🟢 {item.quantity}x {item.item_name}
                      </Text>
                      <Text style={styles.itemPrice}>₹{Number(item.item_price) * item.quantity}</Text>
                    </View>
                  ))}
                </View>
              ) : null}

              {/* Breakdown detail bar */}
              <View style={styles.breakdownRow}>
                <Text style={styles.breakdownText}>
                  Subtotal: ₹{order.subtotal}  •  Delivery: ₹{order.delivery_charge}
                  {order.packaging_charge && Number(order.packaging_charge) > 0 ? `  •  Packaging: ₹${order.packaging_charge}` : ''}
                </Text>
              </View>

              {/* Special Instructions callout */}
              {order.notes && order.notes.trim() !== '' ? (
                <View style={styles.notesBox}>
                  <Text style={styles.notesText}>⚠️ Instruction: "{order.notes}"</Text>
                </View>
              ) : null}

              {/* Dynamic Status Progress Timeline */}
              {renderStatusTimeline(order.status)}

              {/* Interactive Star Rating Container */}
              {renderRatingContainer(order)}

              {/* Card Footer Actions */}
              <View style={styles.orderBottom}>
                {/* Row 1: Payment Method and PDF Receipt */}
                <View style={styles.footerMetaRow}>
                  <View style={styles.paymentMethod}>
                    <View style={styles.paymentIconBg}>
                      <Text style={{ fontSize: 13 }}>{order.payment_method === 'upi' ? '📱' : '💵'}</Text>
                    </View>
                    <Text style={styles.paymentText}>
                      {order.payment_method === 'upi' ? 'Paid via UPI' : 'Cash on Delivery'}
                    </Text>
                  </View>

                  {/* Download Receipt PDF */}
                  <TouchableOpacity
                    style={styles.pdfButton}
                    onPress={() => exportOrderPdf(order)}
                    disabled={generatingPdfId === order.id}
                    activeOpacity={0.7}
                  >
                    {generatingPdfId === order.id ? (
                      <ActivityIndicator size="small" color="#FF6B35" />
                    ) : (
                      <Text style={styles.pdfButtonText}>📄 Receipt</Text>
                    )}
                  </TouchableOpacity>
                </View>

                {/* Row 2: Action Buttons */}
                <View style={styles.footerActionsRow}>
                  {isActiveStatus(order.status) ? (
                    <>
                      <TouchableOpacity
                        style={styles.trackButton}
                        onPress={() => router.push({ pathname: '/order-tracking', params: { orderId: order.id } })}
                        activeOpacity={0.8}
                      >
                        <Text style={styles.trackButtonText}>🛵 Track</Text>
                      </TouchableOpacity>

                      {order.status === 'received' && (
                        <TouchableOpacity
                          style={styles.cancelOrderButton}
                          onPress={() => handleCancelOrder(order.id)}
                          disabled={cancellingOrderId === order.id}
                          activeOpacity={0.8}
                        >
                          {cancellingOrderId === order.id ? (
                            <ActivityIndicator size="small" color="#BA1A1A" />
                          ) : (
                            <Text style={styles.cancelButtonText}>❌ Cancel</Text>
                          )}
                        </TouchableOpacity>
                      )}
                    </>
                  ) : (
                    <>
                      <TouchableOpacity
                        style={styles.reorderButton}
                        onPress={() => handleReorder(order)}
                        disabled={reorderingId === order.id}
                        activeOpacity={0.8}
                      >
                        {reorderingId === order.id ? (
                          <ActivityIndicator size="small" color="#FFFFFF" />
                        ) : (
                          <Text style={styles.reorderButtonText}>🔁 Reorder Feast</Text>
                        )}
                      </TouchableOpacity>

                      <TouchableOpacity
                        style={styles.detailsButton}
                        onPress={() => router.push({ pathname: '/order-tracking', params: { orderId: order.id } })}
                        activeOpacity={0.8}
                      >
                        <Text style={styles.detailsButtonText}>View Details</Text>
                      </TouchableOpacity>
                    </>
                  )}
                </View>
              </View>
            </View>
          ))
        )}
        <View style={{ height: 120 }} />
      </ScrollView>

      {/* Calendar Bottom Sheet Modal */}
      <Modal
        visible={calendarVisible}
        transparent={true}
        animationType="slide"
        onRequestClose={() => setCalendarVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <TouchableOpacity
            style={styles.modalDismiss}
            activeOpacity={1}
            onPress={() => setCalendarVisible(false)}
          />
          <View style={styles.calendarContainer}>
            <View style={styles.calendarHeader}>
              <TouchableOpacity onPress={handlePrevMonth} style={styles.monthNavBtn}>
                <Text style={styles.monthNavBtnText}>◀</Text>
              </TouchableOpacity>
              <Text style={styles.calendarMonthText}>
                {new Date(currentCalendarYear, currentCalendarMonth).toLocaleString('en-IN', {
                  month: 'long',
                  year: 'numeric',
                })}
              </Text>
              <TouchableOpacity onPress={handleNextMonth} style={styles.monthNavBtn}>
                <Text style={styles.monthNavBtnText}>▶</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.calendarWeekdaysRow}>
              {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map((day) => (
                <Text key={day} style={styles.calendarWeekdayText}>
                  {day}
                </Text>
              ))}
            </View>

            <View style={styles.calendarDaysGrid}>{renderCalendarDays()}</View>

            <View style={styles.calendarFooter}>
              <TouchableOpacity
                style={styles.calendarClearBtn}
                onPress={() => {
                  setSelectedDate('all');
                  setCalendarVisible(false);
                }}
              >
                <Text style={styles.calendarClearText}>Clear Filter</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.calendarCloseBtn}
                onPress={() => setCalendarVisible(false)}
              >
                <Text style={styles.calendarCloseText}>Close</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8F9FA',
  },
  header: {
    paddingHorizontal: Spacing.xl,
    paddingTop: Spacing.lg,
    paddingBottom: Spacing.md,
  },
  title: {
    fontSize: 24,
    fontWeight: '800',
    color: Colors.onBackground,
    letterSpacing: -0.5,
  },
  subtitle: {
    fontSize: 13,
    color: Colors.outline,
    marginTop: 2,
    fontWeight: '550' as any,
  },
  badgeContainer: {
    backgroundColor: 'rgba(255, 107, 53, 0.08)',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: Radius.full,
    borderWidth: 1,
    borderColor: 'rgba(255, 107, 53, 0.2)',
  },
  badgeText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#FF6B35',
    letterSpacing: 0.5,
  },
  list: {
    paddingHorizontal: Spacing.xl,
    gap: Spacing.md,
  },
  orderCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: Radius.xl,
    padding: Spacing.xl,
    borderWidth: 1,
    borderColor: '#E9ECEF',
    shadowColor: 'rgba(0,0,0,0.02)',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 1,
    shadowRadius: 16,
    elevation: 2,
  },
  orderTop: {
    paddingBottom: Spacing.md,
  },
  orderIdRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  orderId: {
    fontSize: 15,
    fontWeight: '800',
    color: Colors.onBackground,
  },
  orderDate: {
    fontSize: 12,
    color: Colors.outline,
    fontWeight: '500',
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: Radius.full,
    gap: 4,
  },
  statusIcon: {
    fontSize: 12,
  },
  statusText: {
    fontSize: 12,
    fontWeight: '700',
  },
  notesBox: {
    backgroundColor: '#FFF9C4',
    padding: Spacing.md,
    borderRadius: Radius.lg,
    marginBottom: Spacing.md,
    borderLeftWidth: 3,
    borderLeftColor: '#F57F17',
  },
  notesText: {
    fontSize: 12,
    color: '#5D4037',
    fontWeight: '600',
  },
  orderBottom: {
    borderTopWidth: 1,
    borderTopColor: '#F1F3F5',
    paddingTop: Spacing.md,
  },
  footerMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.sm,
  },
  footerActionsRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  paymentMethod: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  paymentIconBg: {
    width: 26,
    height: 26,
    borderRadius: 8,
    backgroundColor: '#F8F9FA',
    alignItems: 'center',
    justifyContent: 'center',
  },
  paymentText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#495057',
  },
  orderTotal: {
    fontSize: 18,
    fontWeight: '800',
    color: '#FF6B35',
  },
  itemsList: {
    paddingVertical: Spacing.sm,
    borderTopWidth: 1,
    borderTopColor: '#F1F3F5',
    gap: 4,
  },
  itemRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  itemName: {
    fontSize: 13,
    fontWeight: '600',
    color: Colors.onBackground,
    flex: 1,
    marginRight: Spacing.sm,
  },
  itemPrice: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.onBackground,
  },
  breakdownRow: {
    paddingBottom: Spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F3F5',
    marginBottom: Spacing.xs,
  },
  breakdownText: {
    fontSize: 11,
    color: Colors.outline,
    fontWeight: '500',
  },
  trackButton: {
    flex: 1,
    backgroundColor: '#FF6B35',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: Radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#FF6B35',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 3,
  },
  trackButtonText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 12,
  },
  detailsButton: {
    flex: 1,
    backgroundColor: '#F8F9FA',
    borderWidth: 1,
    borderColor: '#E9ECEF',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: Radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  detailsButtonText: {
    color: '#495057',
    fontWeight: '700',
    fontSize: 12,
  },
  emptyState: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 100,
    paddingHorizontal: Spacing.xl,
  },
  emptyIcon: {
    fontSize: 64,
    marginBottom: Spacing.lg,
  },
  emptyTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: Colors.onBackground,
  },
  emptySubtitle: {
    fontSize: 13,
    color: Colors.outline,
    marginTop: 6,
    textAlign: 'center',
    marginBottom: Spacing.xxl,
  },
  orderBtn: {
    backgroundColor: Colors.primary,
    paddingHorizontal: 36,
    paddingVertical: 14,
    borderRadius: Radius.full,
    shadowColor: Colors.primary,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.25,
    shadowRadius: 15,
    elevation: 4,
  },
  orderBtnText: {
    color: Colors.white,
    fontSize: 15,
    fontWeight: '800',
  },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: Radius.lg,
    paddingHorizontal: Spacing.md,
    paddingVertical: Platform.OS === 'ios' ? 10 : 6,
    marginTop: Spacing.md,
    borderWidth: 1,
    borderColor: '#E9ECEF',
  },
  searchIconEmoji: {
    fontSize: 16,
    marginRight: Spacing.sm,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    color: Colors.onBackground,
    fontWeight: '500',
  },
  filtersWrapper: {
    marginTop: Spacing.md,
  },
  filtersContent: {
    gap: Spacing.xs,
    paddingRight: Spacing.xl,
  },
  filterPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: Radius.full,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E9ECEF',
    marginRight: 4,
  },
  filterPillSelected: {
    backgroundColor: Colors.primary,
    borderColor: Colors.primary,
  },
  filterPillIcon: {
    fontSize: 12,
    marginRight: 4,
  },
  filterPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#495057',
  },
  filterPillTextSelected: {
    color: '#FFFFFF',
  },
  dateFiltersWrapper: {
    marginTop: Spacing.xs,
  },
  dateFiltersContent: {
    gap: Spacing.xs,
    paddingRight: Spacing.xl,
  },
  datePill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: Radius.full,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E9ECEF',
    marginRight: 4,
  },
  datePillSelected: {
    backgroundColor: 'rgba(255, 107, 53, 0.08)',
    borderColor: 'rgba(255, 107, 53, 0.3)',
  },
  datePillIcon: {
    fontSize: 11,
    marginRight: 4,
  },
  datePillText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#6C757D',
  },
  datePillTextSelected: {
    color: '#FF6B35',
    fontWeight: '700',
  },
  pdfButton: {
    borderWidth: 1,
    borderColor: 'rgba(255, 107, 53, 0.3)',
    borderRadius: Radius.full,
    paddingHorizontal: 14,
    paddingVertical: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
  },
  pdfButtonText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FF6B35',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'flex-end',
  },
  modalDismiss: {
    flex: 1,
  },
  calendarContainer: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: Radius.xl,
    borderTopRightRadius: Radius.xl,
    padding: Spacing.xl,
    paddingBottom: Spacing.xxl + 20,
  },
  calendarHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.md,
  },
  monthNavBtn: {
    width: 36,
    height: 36,
    borderRadius: Radius.full,
    backgroundColor: '#F8F9FA',
    alignItems: 'center',
    justifyContent: 'center',
  },
  monthNavBtnText: {
    fontSize: 14,
    fontWeight: 'bold',
    color: '#495057',
  },
  calendarMonthText: {
    fontSize: 16,
    fontWeight: '800',
    color: Colors.onBackground,
  },
  calendarWeekdaysRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: Spacing.xs,
  },
  calendarWeekdayText: {
    width: '14.28%',
    textAlign: 'center',
    fontSize: 11,
    fontWeight: '700',
    color: '#ADB5BD',
  },
  calendarDaysGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginBottom: Spacing.lg,
  },
  calendarDayCell: {
    width: '14.28%',
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 2,
    borderRadius: Radius.full,
  },
  calendarDayCellSelected: {
    backgroundColor: Colors.primary,
  },
  calendarDayCellToday: {
    backgroundColor: 'rgba(255, 107, 53, 0.08)',
  },
  calendarDayCellDisabled: {
    opacity: 0.25,
  },
  calendarDayCellEmpty: {
    width: '14.28%',
    height: 40,
  },
  calendarDayText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#343A40',
  },
  calendarDayTextSelected: {
    color: '#FFFFFF',
    fontWeight: '800',
  },
  calendarDayTextToday: {
    color: Colors.primary,
    fontWeight: '800',
  },
  calendarDayTextDisabled: {
    color: '#ADB5BD',
  },
  calendarFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: Spacing.md,
  },
  calendarClearBtn: {
    flex: 1,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: Radius.full,
    borderWidth: 1,
    borderColor: '#CED4DA',
    backgroundColor: '#FFFFFF',
  },
  calendarClearText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#495057',
  },
  calendarCloseBtn: {
    flex: 1,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: Radius.full,
    backgroundColor: Colors.primary,
  },
  calendarCloseText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  statsContainer: {
    marginVertical: Spacing.md,
  },
  statsCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: Radius.lg,
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderColor: '#E9ECEF',
    shadowColor: 'rgba(0,0,0,0.02)',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 1,
    shadowRadius: 8,
    elevation: 1,
  },
  statBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  statEmoji: {
    fontSize: 20,
  },
  statVal: {
    fontSize: 14,
    fontWeight: '800',
    color: Colors.onBackground,
  },
  statLbl: {
    fontSize: 9,
    fontWeight: '700',
    color: Colors.outline,
    marginTop: 1,
  },
  statDivider: {
    width: 1,
    height: 24,
    backgroundColor: '#E9ECEF',
  },
  reorderButton: {
    flex: 1,
    backgroundColor: Colors.primary,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: Radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: Colors.primary,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 4,
    elevation: 2,
  },
  reorderButtonText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 12,
  },
  // Timeline Styles
  timelineContainer: {
    marginVertical: Spacing.md,
    paddingHorizontal: Spacing.xs,
    position: 'relative',
  },
  timelineTrackLine: {
    position: 'absolute',
    top: 15,
    left: '12%',
    right: '12%',
    height: 3,
    backgroundColor: '#E9ECEF',
    borderRadius: 2,
    zIndex: 1,
  },
  timelineTrackLineFilled: {
    height: '100%',
    backgroundColor: '#4CAF50',
    borderRadius: 2,
  },
  timelineStepsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    zIndex: 2,
  },
  timelineStepColumn: {
    alignItems: 'center',
    width: '22%',
  },
  timelineStepDot: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#FFFFFF',
    borderWidth: 2,
    borderColor: '#CED4DA',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 1,
  },
  timelineStepDotCompleted: {
    borderColor: '#4CAF50',
    backgroundColor: '#E8F5E9',
  },
  timelineStepDotActive: {
    borderColor: Colors.primary,
    backgroundColor: '#FFF3E0',
    borderWidth: 2.5,
    shadowColor: Colors.primary,
    shadowOpacity: 0.2,
    shadowRadius: 6,
    elevation: 3,
  },
  timelineStepEmoji: {
    fontSize: 13,
  },
  timelineStepLabel: {
    fontSize: 8.5,
    fontWeight: '600',
    color: '#868E96',
    marginTop: Spacing.xs,
    textAlign: 'center',
  },
  timelineStepLabelActive: {
    color: Colors.onBackground,
    fontWeight: '800',
  },

  // Ratings Styles
  ratingBox: {
    backgroundColor: '#FFFDE7',
    borderWidth: 1,
    borderColor: '#FFF59D',
    borderRadius: Radius.md,
    padding: Spacing.md,
    marginVertical: Spacing.sm,
  },
  ratingContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  ratingContentCol: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.xs,
  },
  ratingText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#5D4037',
  },
  ratingPromptText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#5D4037',
    marginBottom: Spacing.xs,
  },
  starsRow: {
    flexDirection: 'row',
    gap: Spacing.md,
  },
  starTouchable: {
    padding: Spacing.xs,
  },
  starIconBig: {
    fontSize: 22,
  },
  ratingBadge: {
    fontSize: 8.5,
    fontWeight: '800',
    color: '#F57F17',
    backgroundColor: '#FFF9C4',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radius.sm,
    overflow: 'hidden',
  },

  // Cancellation Styles
  cancelOrderButton: {
    flex: 1,
    backgroundColor: '#FFF5F5',
    borderWidth: 1,
    borderColor: '#FFE3E3',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: Radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelButtonText: {
    color: '#E53935',
    fontWeight: '800',
    fontSize: 12,
  },
});
