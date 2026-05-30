import React, { useEffect, useState, useCallback } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  Alert,
  RefreshControl,
  TextInput,
  Modal,
  Switch,
  ActivityIndicator,
  BackHandler,
  Share,
  Platform,
  KeyboardAvoidingView,
  Linking,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Colors, Radius, Spacing } from '../lib/theme';
import { supabase } from '../lib/supabase';
import { Order, MenuItem, Category } from '../lib/types';
import { useAppStore } from '../lib/store';
import { handleLogout as authSessionLogout } from '../lib/auth-session';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';

const STATUS_OPTIONS = [
  { key: 'received', label: 'Received', icon: '📋', color: Colors.statusReceived },
  { key: 'preparing', label: 'Preparing', icon: '🍳', color: Colors.statusPreparing },
  { key: 'packed', label: 'Packed (Packaging)', icon: '📦', color: '#9C27B0' },
  { key: 'out_for_delivery', label: 'Out for Delivery', icon: '🛵', color: Colors.statusOutForDelivery },
  { key: 'delivered', label: 'Delivered', icon: '✅', color: Colors.statusDelivered },
  { key: 'cancelled', label: 'Cancelled', icon: '❌', color: Colors.statusCancelled },
];

export default function AdminScreen() {
  const insets = useSafeAreaInsets();
  const [adminTab, setAdminTab] = useState<'home' | 'orders' | 'menu'>('home');
  const [storeOpen, setStoreOpen] = useState(true);
  const [orderFilter, setOrderFilter] = useState<'all' | 'received' | 'preparing' | 'packed' | 'out_for_delivery' | 'delivered'>('all');
  const [selectedDate, setSelectedDate] = useState<string>('all');
  
  const [orders, setOrders] = useState<Order[]>([]);
  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [loading, setLoading] = useState(true);
  
  const [statusModalVisible, setStatusModalVisible] = useState(false);
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [isEditingOrder, setIsEditingOrder] = useState(false);
  const [editOrderName, setEditOrderName] = useState('');
  const [editOrderPhone, setEditOrderPhone] = useState('');
  const [editOrderAddress, setEditOrderAddress] = useState('');
  const [savingOrderDetails, setSavingOrderDetails] = useState(false);
  const [menuModalVisible, setMenuModalVisible] = useState(false);
  const [editingItem, setEditingItem] = useState<Partial<MenuItem>>({});
  const [selectedDayIndex, setSelectedDayIndex] = useState<number | null>(6);
  const [calendarVisible, setCalendarVisible] = useState(false);
  const [currentCalendarMonth, setCurrentCalendarMonth] = useState(new Date().getMonth());
  const [currentCalendarYear, setCurrentCalendarYear] = useState(new Date().getFullYear());
  
  const [newOrderToast, setNewOrderToast] = useState<{ id: string; customerName: string; total: number } | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  
  const profile = useAppStore((s) => s.profile);
  const session = useAppStore((s) => s.session);
  const router = useRouter();

  const fetchOrders = useCallback(async () => {
    const { data } = await supabase
      .from('orders')
      .select('*, order_items(*)')
      .order('created_at', { ascending: false });
    if (data) setOrders(data as Order[]);
  }, []);

  const fetchMenuItems = useCallback(async () => {
    const { data } = await supabase
      .from('menu_items')
      .select('*')
      .order('name');
    if (data) setMenuItems(data as MenuItem[]);
  }, []);

  const fetchCategories = useCallback(async () => {
    const { data } = await supabase
      .from('categories')
      .select('*')
      .eq('is_active', true)
      .order('display_order');
    if (data) setCategories(data as Category[]);
  }, []);

  const fetchStoreStatus = useCallback(async () => {
    const { data } = await supabase
      .from('store_settings')
      .select('value')
      .eq('key', 'store_open')
      .single();
    if (data) setStoreOpen(data.value);
  }, []);

  const toggleStoreStatus = async (value: boolean) => {
    setStoreOpen(value);
    const { error } = await supabase
      .from('store_settings')
      .update({ value })
      .eq('key', 'store_open');
    if (error) {
      Alert.alert('Error', 'Failed to update store status: ' + error.message);
      setStoreOpen(!value);
    }
  };

  const loadData = useCallback(async () => {
    setLoading(true);
    await Promise.all([fetchOrders(), fetchMenuItems(), fetchStoreStatus(), fetchCategories()]);
    setLoading(false);
  }, [fetchOrders, fetchMenuItems, fetchStoreStatus, fetchCategories]);

  useEffect(() => {
    const backAction = () => {
      Alert.alert('Exit App', 'Are you sure you want to exit PooriWala Admin?', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Exit', style: 'destructive', onPress: () => BackHandler.exitApp() },
      ]);
      return true;
    };

    const backHandler = BackHandler.addEventListener('hardwareBackPress', backAction);
    return () => backHandler.remove();
  }, []);

  useEffect(() => {
    if (session && profile?.role === 'admin') {
      loadData();

      const channel = supabase
        .channel('admin-orders-realtime')
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'orders' },
          (payload: any) => {
            fetchOrders();
            if (payload.eventType === 'INSERT') {
              const newOrder = payload.new;
              setNewOrderToast({
                id: newOrder.id,
                customerName: newOrder.customer_name || 'Guest',
                total: Number(newOrder.total) || 0,
              });
              setTimeout(() => {
                setNewOrderToast((prev) => (prev?.id === newOrder.id ? null : prev));
              }, 8000);
            }
          }
        )
        .subscribe();

      const storeChannel = supabase
        .channel('admin-store-settings-realtime')
        .on(
          'postgres_changes',
          { event: 'UPDATE', schema: 'public', table: 'store_settings', filter: 'key=eq.store_open' },
          (payload: any) => {
            if (payload.new) setStoreOpen(payload.new.value);
          }
        )
        .subscribe();

      return () => {
        supabase.removeChannel(channel);
        supabase.removeChannel(storeChannel);
      };
    }
  }, [profile, session, loadData, fetchOrders, fetchStoreStatus]);

  const onRefresh = async () => {
    setRefreshing(true);
    await Promise.all([fetchOrders(), fetchMenuItems(), fetchCategories()]);
    setRefreshing(false);
  };

  const updateOrderStatus = async (orderId: string, status: string) => {
    const { error } = await supabase
      .from('orders')
      .update({ status })
      .eq('id', orderId);
    if (error) {
      Alert.alert('Error', error.message);
    } else {
      setStatusModalVisible(false);
      fetchOrders();
    }
  };

  const saveOrderDetails = async () => {
    if (!selectedOrder) return;
    if (!editOrderName.trim() || !editOrderPhone.trim() || !editOrderAddress.trim()) {
      Alert.alert('Validation Error', 'Name, phone, and delivery address are all required.');
      return;
    }

    setSavingOrderDetails(true);
    
    // 1. Update the static order copy details
    const { error: orderError } = await supabase
      .from('orders')
      .update({
        customer_name: editOrderName.trim(),
        customer_phone: editOrderPhone.trim(),
        delivery_address: editOrderAddress.trim(),
      })
      .eq('id', selectedOrder.id);

    // 2. Globally update the customer's profile if linked to a user account
    if (!orderError && selectedOrder.user_id) {
      await supabase
        .from('profiles')
        .update({
          full_name: editOrderName.trim(),
          phone: editOrderPhone.trim(),
          address: editOrderAddress.trim(),
        })
        .eq('id', selectedOrder.user_id);
    }

    setSavingOrderDetails(false);

    if (orderError) {
      Alert.alert('Error', 'Failed to update order details: ' + orderError.message);
    } else {
      setSelectedOrder((prev) => prev ? {
        ...prev,
        customer_name: editOrderName.trim(),
        customer_phone: editOrderPhone.trim(),
        delivery_address: editOrderAddress.trim(),
      } : null);
      setIsEditingOrder(false);
      fetchOrders();
      Alert.alert('Success', 'Order and Profile details updated successfully!');
    }
  };

  const updateOrderEta = async (orderId: string, mins: number) => {
    const { error } = await supabase
      .from('orders')
      .update({ estimated_delivery_mins: mins })
      .eq('id', orderId);
    if (error) {
      Alert.alert('Error', 'Failed to update ETA: ' + error.message);
    } else {
      setSelectedOrder((prev) => (prev ? { ...prev, estimated_delivery_mins: mins } : null));
      fetchOrders();
    }
  };

  const deleteOrder = async (orderId: string) => {
    Alert.alert(
      'Confirm Delete',
      'Are you sure you want to delete this order permanently? This will remove it from all histories.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            const { error } = await supabase
              .from('orders')
              .delete()
              .eq('id', orderId);
            if (error) {
              Alert.alert('Error', error.message);
            } else {
              setStatusModalVisible(false);
              fetchOrders();
            }
          },
        },
      ]
    );
  };

  const toggleItemAvailability = async (item: MenuItem) => {
    const { error } = await supabase
      .from('menu_items')
      .update({ is_available: !item.is_available })
      .eq('id', item.id);
    if (error) {
      Alert.alert('Error', error.message);
    } else {
      fetchMenuItems();
    }
  };

  const deleteMenuItem = async (itemId: string) => {
    Alert.alert(
      'Confirm Delete',
      'Are you sure you want to delete this item?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            const { error } = await supabase
              .from('menu_items')
              .delete()
              .eq('id', itemId);
            if (error) {
              Alert.alert('Error', error.message);
            } else {
              fetchMenuItems();
            }
          },
        },
      ]
    );
  };

  const saveMenuItem = async () => {
    if (!editingItem.name || editingItem.price === undefined || editingItem.price === null) {
      Alert.alert('Error', 'Name and price are required');
      return;
    }

    const payload = {
      name: editingItem.name,
      description: editingItem.description || '',
      price: Number(editingItem.price),
      is_available: editingItem.is_available ?? true,
      is_veg: editingItem.is_veg ?? true,
      is_bestseller: editingItem.is_bestseller ?? false,
      is_todays_special: editingItem.is_todays_special ?? false,
      spice_level: Number(editingItem.spice_level ?? 1),
      prep_time_mins: Number(editingItem.prep_time_mins ?? 20),
      image_url: editingItem.image_url || 'https://images.unsplash.com/photo-1631452180519-c014fe946bc7?w=400',
      stock_limit: editingItem.stock_limit !== undefined && editingItem.stock_limit !== null ? Number(editingItem.stock_limit) : null,
      packaging_charge: Number(editingItem.packaging_charge ?? 0),
      category_id: editingItem.category_id || (categories[0]?.id || null),
    };

    if (editingItem.id) {
      const { error } = await supabase
        .from('menu_items')
        .update(payload)
        .eq('id', editingItem.id);
      if (error) Alert.alert('Error', error.message);
    } else {
      const { error } = await supabase
        .from('menu_items')
        .insert(payload);
      if (error) Alert.alert('Error', error.message);
    }

    setMenuModalVisible(false);
    setEditingItem({});
    fetchMenuItems();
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

  const exportOrderPdf = async (order: Order) => {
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
    }
  };

  const getTimeElapsed = (dateStr: string) => {
    const elapsedMs = new Date().getTime() - new Date(dateStr).getTime();
    const mins = Math.floor(elapsedMs / 60000);
    if (mins < 1) return 'Just now';
    if (mins < 60) return `${mins}m ago`;
    const hours = Math.floor(mins / 60);
    if (hours < 24) return `${hours}h ago`;
    return `${Math.floor(hours / 24)}d ago`;
  };

  const getStatusStyle = (status: string) => {
    const s = STATUS_OPTIONS.find((o) => o.key === status);
    return { color: s?.color || Colors.outline, icon: s?.icon || '📋', label: s?.label || status };
  };

  const getNextStatus = (currentStatus: string) => {
    switch (currentStatus) {
      case 'received': return 'preparing';
      case 'preparing': return 'packed';
      case 'packed': return 'out_for_delivery';
      case 'out_for_delivery': return 'delivered';
      default: return null;
    }
  };

  const getNextStatusLabel = (currentStatus: string) => {
    switch (currentStatus) {
      case 'received': return '🍳 Accept Order';
      case 'preparing': return '📦 Ready / Packed';
      case 'packed': return '🛵 Out for Delivery';
      case 'out_for_delivery': return '✅ Deliver Order';
      default: return null;
    }
  };

  // Stats Calculations
  const getTodayRevenue = () => {
    const todayStr = new Date().toDateString();
    return orders
      .filter((o) => new Date(o.created_at).toDateString() === todayStr && o.status !== 'cancelled')
      .reduce((sum, o) => sum + Number(o.total), 0);
  };

  const shareDailyReport = async () => {
    const todayStr = new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
    const todayOrders = orders.filter((o) => new Date(o.created_at).toDateString() === new Date().toDateString());
    const completedToday = todayOrders.filter((o) => o.status === 'delivered');
    const cancelledToday = todayOrders.filter((o) => o.status === 'cancelled');
    const activeCount = orders.filter((o) => !['delivered', 'cancelled'].includes(o.status)).length;
    const todayRev = completedToday.reduce((sum, o) => sum + Number(o.total), 0);
    
    // Calculate bestseller item
    const itemCounts: { [name: string]: number } = {};
    orders.forEach((o) => {
      if (o.status !== 'cancelled' && o.order_items) {
        o.order_items.forEach((item) => {
          itemCounts[item.item_name] = (itemCounts[item.item_name] || 0) + item.quantity;
        });
      }
    });
    const sortedItems = Object.entries(itemCounts).sort((a, b) => b[1] - a[1]);
    const bestsellerText = sortedItems.length > 0 
      ? `🔥 Bestseller: *${sortedItems[0][0]}* (${sortedItems[0][1]} sold)`
      : '🔥 Bestseller: None yet';

    const message = `🍳 *POORIWALA DAILY REPORT* (${todayStr})\n` +
      `------------------------------------\n` +
      `💵 Today's Revenue: *₹${todayRev}*\n` +
      `📋 Live Kitchen Queue: *${activeCount} active*\n` +
      `✅ Completed: *${completedToday.length}*\n` +
      `❌ Cancelled: *${cancelledToday.length}*\n` +
      `${bestsellerText}\n` +
      `------------------------------------\n` +
      `Sent from PooriWala Admin Panel`;
    
    try {
      await Share.share({ message });
    } catch (error: any) {
      Alert.alert('Error', 'Failed to share report: ' + error.message);
    }
  };

  const getPendingCount = () => {
    return orders.filter((o) => o.status === 'received').length;
  };

  const getActiveCount = () => {
    return orders.filter((o) => !['delivered', 'cancelled'].includes(o.status)).length;
  };

  const getTodayCompletedCount = () => {
    const todayStr = new Date().toDateString();
    return orders.filter((o) => new Date(o.created_at).toDateString() === todayStr && o.status === 'delivered').length;
  };

  const getTodayCancelledCount = () => {
    const todayStr = new Date().toDateString();
    return orders.filter((o) => new Date(o.created_at).toDateString() === todayStr && o.status === 'cancelled').length;
  };



  const getTopSellingItems = () => {
    const itemCounts: { [name: string]: number } = {};
    orders.forEach((o) => {
      if (o.status !== 'cancelled' && o.order_items) {
        o.order_items.forEach((item) => {
          itemCounts[item.item_name] = (itemCounts[item.item_name] || 0) + item.quantity;
        });
      }
    });
    const sorted = Object.entries(itemCounts)
      .map(([name, sales]) => ({ name, sales }))
      .sort((a, b) => b.sales - a.sales);
      
    return sorted.slice(0, 3);
  };

  const getWeeklyRevenueData = () => {
    const data = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const dayStr = d.toLocaleDateString('en-IN', { weekday: 'short' });
      const dateStr = d.toDateString();
      
      const realTotal = orders
        .filter((o) => new Date(o.created_at).toDateString() === dateStr && o.status !== 'cancelled')
        .reduce((sum, o) => sum + Number(o.total), 0);
        
      data.push({ day: dayStr, amount: realTotal });
    }
    return data;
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
    
    // Set hours to 0 to compare days correctly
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

  const filteredOrders = dateFilteredOrders
    .filter((order) => {
      if (orderFilter !== 'all' && order.status !== orderFilter) return false;
      
      if (searchQuery.trim().length > 0) {
        const q = searchQuery.toLowerCase().trim();
        const matchesName = order.customer_name.toLowerCase().includes(q);
        const matchesPhone = order.customer_phone ? order.customer_phone.includes(q) : false;
        const matchesId = order.id.toLowerCase().includes(q) || `pw-${order.id.slice(0, 8)}`.toLowerCase().includes(q);
        return matchesName || matchesPhone || matchesId;
      }
      
      return true;
    })
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

  const weeklyData = getWeeklyRevenueData();
  const maxAmount = Math.max(...weeklyData.map(d => d.amount), 1);
  const topSelling = getTopSellingItems();
  const maxSales = Math.max(...topSelling.map(i => i.sales), 1);

  const dateOptions = [
    { label: '📅 All Dates', value: 'all' },
    { label: 'Today', value: 'today' },
    { label: 'Yesterday', value: 'yesterday' },
  ];
  for (let i = 2; i < 7; i++) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    dateOptions.push({
      label: d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }),
      value: d.toDateString(),
    });
  }
  if (selectedDate !== 'all' && selectedDate !== 'today' && selectedDate !== 'yesterday' && !dateOptions.some(opt => opt.value === selectedDate)) {
    const customDateObj = new Date(selectedDate);
    dateOptions.push({
      label: '📅 ' + customDateObj.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }),
      value: selectedDate,
    });
  }

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={Colors.primary} />
        <Text style={styles.loadingText}>Loading Admin Dashboard...</Text>
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      {/* Top Header Row */}
      <View style={styles.headerRow}>
        <View style={styles.headerLeft}>
          <Text style={styles.headerEmoji}>🍳</Text>
          <Text style={styles.headerTitle}>PooriWala Admin</Text>
        </View>
        <View style={styles.storeStatusWrapper}>
          <Text style={styles.storeStatusText}>{storeOpen ? 'Accepting Orders' : 'Store Closed'}</Text>
          <Switch
            value={storeOpen}
            onValueChange={toggleStoreStatus}
            trackColor={{ false: '#767577', true: Colors.primaryContainer }}
            thumbColor={storeOpen ? Colors.primary : '#f4f3f4'}
          />
        </View>
      </View>

      {/* Real-time New Order Toast Banner */}
      {newOrderToast && (
        <TouchableOpacity
          style={styles.toastBanner}
          activeOpacity={0.9}
          onPress={() => {
            setAdminTab('orders');
            const targetOrder = orders.find((o) => o.id === newOrderToast.id);
            if (targetOrder) {
              setSelectedOrder(targetOrder);
              setStatusModalVisible(true);
            }
            setNewOrderToast(null);
          }}
        >
          <View style={styles.toastContent}>
            <Text style={styles.toastBell}>🔔</Text>
            <View style={styles.toastTextWrapper}>
              <Text style={styles.toastTitle}>New Order Received!</Text>
              <Text style={styles.toastSubtitle}>
                {newOrderToast.customerName} • ₹{newOrderToast.total}
              </Text>
            </View>
            <Text style={styles.toastActionText}>View →</Text>
          </View>
        </TouchableOpacity>
      )}

      {/* Main View switching based on adminTab */}
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.primary} />
        }
      >
        {adminTab === 'home' && (
          <View style={styles.dashboardSection}>
            <View style={styles.dashboardTitleSection}>
              <Text style={styles.dashboardTitle}>Order Management</Text>
              <Text style={styles.dashboardSubtitle}>Manage active deliveries and kitchen queue.</Text>
            </View>

            {/* Quick Stats Bento */}
            <View style={styles.statsContainer}>
              {/* Today's Revenue - Prominent Full Width Card */}
              <View style={[styles.bentoCard, styles.bentoCardRevenue, { marginBottom: Spacing.md }]}>
                <View style={styles.bentoCardHeader}>
                  <Text style={styles.bentoCardIcon}>💵</Text>
                  <Text style={styles.bentoCardLabel}>TODAY'S REVENUE</Text>
                </View>
                <Text style={styles.bentoCardValueBig}>₹{getTodayRevenue()}</Text>
                <View style={styles.bentoRow}>
                  <TouchableOpacity style={styles.bentoActionLink} onPress={() => setAdminTab('orders')}>
                    <Text style={styles.bentoActionLinkText}>View Orders →</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={[styles.bentoActionLink, { flexDirection: 'row', alignItems: 'center', gap: 4 }]} onPress={shareDailyReport}>
                    <Text style={styles.bentoActionLinkText}>Share Report 📤</Text>
                  </TouchableOpacity>
                </View>
              </View>

              {/* Row for other stats */}
              <View style={[styles.bentoGrid, { gap: 8 }]}>
                <View style={[styles.bentoCard, styles.bentoCardMini, styles.bentoCardPrimary, { flex: 1 }]}>
                  <View style={styles.bentoCardHeaderMini}>
                    <Text style={styles.bentoCardIcon}>📋</Text>
                    <Text style={styles.bentoCardLabelMini}>LIVE QUEUE</Text>
                  </View>
                  <Text style={styles.bentoCardValueMini}>{getActiveCount()}</Text>
                </View>
                
                <View style={[styles.bentoCard, styles.bentoCardMini, styles.bentoCardSuccess, { flex: 1 }]}>
                  <View style={styles.bentoCardHeaderMini}>
                    <Text style={styles.bentoCardIcon}>✅</Text>
                    <Text style={styles.bentoCardLabelMini}>COMPLETED</Text>
                  </View>
                  <Text style={styles.bentoCardValueMini}>{getTodayCompletedCount()}</Text>
                </View>
                
                <View style={[styles.bentoCard, styles.bentoCardMini, styles.bentoCardDanger, { flex: 1 }]}>
                  <View style={styles.bentoCardHeaderMini}>
                    <Text style={styles.bentoCardIcon}>❌</Text>
                    <Text style={styles.bentoCardLabelMini}>CANCELLED</Text>
                  </View>
                  <Text style={styles.bentoCardValueMini}>{getTodayCancelledCount()}</Text>
                </View>
              </View>
            </View>

            {/* Weekly Revenue Trend Chart */}
            <View style={styles.analyticsCard}>
              <View style={styles.analyticsHeader}>
                <View>
                  <Text style={styles.analyticsTitle}>Weekly Revenue</Text>
                  {selectedDayIndex !== null && weeklyData[selectedDayIndex] && (
                    <Text style={styles.selectedDayRevenueText}>
                      {weeklyData[selectedDayIndex].day}: <Text style={styles.boldAmount}>₹{weeklyData[selectedDayIndex].amount}</Text>
                    </Text>
                  )}
                </View>
                <Text style={styles.analyticsGrowth}>
                  Total: ₹{weeklyData.reduce((sum, d) => sum + d.amount, 0)}
                </Text>
              </View>
              <View style={styles.chartContainer}>
                {weeklyData.map((d, index) => {
                  const barHeight = (d.amount / maxAmount) * 90; // max height 90px
                  const isSelected = selectedDayIndex === index;
                  return (
                    <TouchableOpacity 
                      key={index} 
                      style={styles.chartBarWrapper}
                      activeOpacity={0.7}
                      onPress={() => setSelectedDayIndex(index)}
                    >
                      <Text style={[
                        styles.chartBarAmount,
                        isSelected && styles.chartBarAmountSelected
                      ]}>
                        ₹{d.amount}
                      </Text>
                      <View style={[
                        styles.chartBar, 
                        { height: Math.max(8, barHeight) },
                        isSelected && styles.chartBarSelected
                      ]} />
                      <Text style={[
                        styles.chartBarLabel,
                        isSelected && styles.chartBarLabelSelected
                      ]}>{d.day}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            {/* Top Selling Items Progress Bars */}
            <View style={styles.analyticsCard}>
              <Text style={styles.analyticsTitle}>Top Selling Items</Text>
              <View style={styles.topItemsList}>
                {topSelling.length === 0 ? (
                  <Text style={styles.noDataText}>No sales recorded yet.</Text>
                ) : (
                  topSelling.map((item, index) => {
                    const progressWidth = `${(item.sales / maxSales) * 100}%` as any;
                    return (
                      <View key={index} style={styles.topItemRow}>
                        <View style={styles.topItemHeader}>
                          <Text style={styles.topItemName}>{item.name}</Text>
                          <Text style={styles.topItemSales}>{item.sales} sales</Text>
                        </View>
                        <View style={styles.progressBarBg}>
                          <View style={[styles.progressBarFill, { width: progressWidth, backgroundColor: index === 0 ? Colors.primary : index === 1 ? '#e7c269' : '#bcbcbc' }]} />
                        </View>
                      </View>
                    );
                  })
                )}
              </View>
            </View>

          </View>
        )}

        {adminTab === 'orders' && (
          <View style={styles.ordersSection}>
            <Text style={styles.sectionTitle}>Orders Queue</Text>

            {/* Search Input Bar */}
            <View style={styles.searchBarContainer}>
              <Text style={styles.searchIcon}>🔍</Text>
              <TextInput
                style={styles.searchBarInput}
                placeholder="Search name, phone, or ID..."
                placeholderTextColor={Colors.outline}
                value={searchQuery}
                onChangeText={setSearchQuery}
                clearButtonMode="while-editing"
              />
              {searchQuery.length > 0 && (
                <TouchableOpacity onPress={() => setSearchQuery('')} style={styles.clearSearchBtn}>
                  <Text style={styles.clearSearchText}>✕</Text>
                </TouchableOpacity>
              )}
            </View>

            {/* Date Filter Tabs Scroll */}
            <View style={styles.dateFilterContainer}>
              <View style={styles.dateFilterHeader}>
                <Text style={styles.filterSectionLabel}>Filter by Date</Text>
                <TouchableOpacity
                  style={styles.calendarTriggerBtn}
                  onPress={() => setCalendarVisible(true)}
                >
                  <Text style={styles.calendarTriggerBtnText}>📅 Calendar</Text>
                </TouchableOpacity>
              </View>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.dateFilterScroll}>
                {dateOptions.map((opt) => {
                  const isActive = selectedDate === opt.value;
                  return (
                    <TouchableOpacity
                      key={opt.value}
                      style={[styles.dateFilterChip, isActive && styles.dateFilterChipActive]}
                      onPress={() => setSelectedDate(opt.value)}
                    >
                      <Text style={[styles.dateFilterChipText, isActive && styles.dateFilterChipTextActive]}>
                        {opt.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </View>
            
            {/* Filter Tabs scroll */}
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterScroll}>
              <TouchableOpacity
                style={[styles.filterChip, orderFilter === 'all' && styles.filterChipActive]}
                onPress={() => setOrderFilter('all')}
              >
                <Text style={[styles.filterChipText, orderFilter === 'all' && styles.filterChipTextActive]}>
                  All ({dateFilteredOrders.length})
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.filterChip, orderFilter === 'received' && styles.filterChipActive]}
                onPress={() => setOrderFilter('received')}
              >
                <Text style={[styles.filterChipText, orderFilter === 'received' && styles.filterChipTextActive]}>
                  Pending ({dateFilteredOrders.filter(o => o.status === 'received').length})
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.filterChip, orderFilter === 'preparing' && styles.filterChipActive]}
                onPress={() => setOrderFilter('preparing')}
              >
                <Text style={[styles.filterChipText, orderFilter === 'preparing' && styles.filterChipTextActive]}>
                  Preparing ({dateFilteredOrders.filter(o => o.status === 'preparing').length})
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.filterChip, orderFilter === 'packed' && styles.filterChipActive]}
                onPress={() => setOrderFilter('packed')}
              >
                <Text style={[styles.filterChipText, orderFilter === 'packed' && styles.filterChipTextActive]}>
                  Packed ({dateFilteredOrders.filter(o => o.status === 'packed').length})
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.filterChip, orderFilter === 'out_for_delivery' && styles.filterChipActive]}
                onPress={() => setOrderFilter('out_for_delivery')}
              >
                <Text style={[styles.filterChipText, orderFilter === 'out_for_delivery' && styles.filterChipTextActive]}>
                  On Delivery ({dateFilteredOrders.filter(o => o.status === 'out_for_delivery').length})
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.filterChip, orderFilter === 'delivered' && styles.filterChipActive]}
                onPress={() => setOrderFilter('delivered')}
              >
                <Text style={[styles.filterChipText, orderFilter === 'delivered' && styles.filterChipTextActive]}>
                  Delivered ({dateFilteredOrders.filter(o => o.status === 'delivered').length})
                </Text>
              </TouchableOpacity>
            </ScrollView>

            {filteredOrders.length === 0 ? (
              <View style={styles.emptyContainer}>
                <Text style={styles.emptyEmoji}>🍽️</Text>
                <Text style={styles.emptyTitle}>No Orders Found</Text>
                <Text style={styles.emptySubtitle}>There are no orders matching the selected status.</Text>
              </View>
            ) : (
              filteredOrders.map((order) => {
                const statusInfo = getStatusStyle(order.status);
                const totalPackets = order.order_items ? order.order_items.reduce((sum, item) => sum + item.quantity, 0) : 0;
                const nextStatus = getNextStatus(order.status);
                const nextStatusLabel = getNextStatusLabel(order.status);
                
                return (
                  <View key={order.id} style={[styles.orderCard, { borderLeftColor: statusInfo.color }]}>
                    {/* Header */}
                    <View style={styles.orderCardHeader}>
                      <View>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                          <Text style={styles.orderIdText}>#PW-{order.id.slice(0, 4).toUpperCase()}</Text>
                          <View style={{
                            backgroundColor: order.status === 'received' ? '#FFF3E0' : '#ECEFF1',
                            paddingHorizontal: 6,
                            paddingVertical: 2,
                            borderRadius: 4
                          }}>
                            <Text style={{ fontSize: 9, fontWeight: '700', color: order.status === 'received' ? '#E65100' : '#455A64' }}>
                              ⏱️ {getTimeElapsed(order.created_at)}
                            </Text>
                          </View>
                        </View>
                        <Text style={styles.orderTimeText}>{formatDate(order.created_at)}</Text>
                      </View>
                      <View style={[styles.statusBadge, { backgroundColor: statusInfo.color + '18' }]}>
                        <Text style={[styles.statusBadgeText, { color: statusInfo.color }]}>
                          {statusInfo.icon} {statusInfo.label}
                        </Text>
                      </View>
                    </View>

                    {/* Customer Info */}
                    <View style={styles.customerInfoBlock}>
                      <Text style={styles.customerName}>👤 {order.customer_name}</Text>
                      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 }}>
                        <Text style={styles.customerPhone}>📞 {order.customer_phone}</Text>
                        <View style={{ flexDirection: 'row', gap: 8 }}>
                          <TouchableOpacity
                            style={{
                              backgroundColor: '#E8F5E9',
                              paddingHorizontal: 10,
                              paddingVertical: 5,
                              borderRadius: Radius.md,
                              flexDirection: 'row',
                              alignItems: 'center',
                              gap: 4
                            }}
                            onPress={() => Linking.openURL(`tel:${order.customer_phone}`)}
                          >
                            <Text style={{ fontSize: 11, fontWeight: '700', color: '#2E7D32' }}>📞 Call</Text>
                          </TouchableOpacity>
                          <TouchableOpacity
                            style={{
                              backgroundColor: '#E3F2FD',
                              paddingHorizontal: 10,
                              paddingVertical: 5,
                              borderRadius: Radius.md,
                              flexDirection: 'row',
                              alignItems: 'center',
                              gap: 4
                            }}
                            onPress={() => Linking.openURL(`https://wa.me/91${order.customer_phone.replace(/[^0-9]/g, '')}`)}
                          >
                            <Text style={{ fontSize: 11, fontWeight: '700', color: '#1565C0' }}>💬 Chat</Text>
                          </TouchableOpacity>
                        </View>
                      </View>
                      <Text style={[styles.customerAddress, { marginTop: 6 }]}>📍 {order.delivery_address}</Text>
                    </View>

                    {/* Order Items */}
                    <View style={styles.itemsBlock}>
                      <Text style={styles.itemsBlockTitle}>Items ({totalPackets} packets):</Text>
                      {order.order_items && order.order_items.map((item) => (
                        <View key={item.id} style={{ flexDirection: 'row', justifyContent: 'space-between', marginVertical: 2 }}>
                          <Text style={styles.itemText}>
                            🟢 {item.quantity}x {item.item_name}
                          </Text>
                          <Text style={{ fontSize: 12, fontWeight: '600', color: Colors.onBackground }}>
                            ₹{Number(item.item_price) * item.quantity}
                          </Text>
                        </View>
                      ))}
                    </View>

                    {/* Special Notes Warning Banner */}
                    {order.notes && order.notes.trim() !== '' ? (
                      <View style={styles.notesWarningBanner}>
                        <Text style={styles.notesWarningText}>⚠️ Special Instructions: "{order.notes}"</Text>
                      </View>
                    ) : null}

                    {/* Footer / Total & Quick Actions */}
                    <View style={[styles.orderFooter, { flexDirection: 'column', alignItems: 'stretch', gap: 4, paddingVertical: Spacing.sm }]}>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: '#ECEFF1', paddingBottom: 6, marginBottom: 4 }}>
                        <Text style={{ fontSize: 11, color: Colors.outline }}>Subtotal: ₹{order.subtotal}</Text>
                        <Text style={{ fontSize: 11, color: Colors.outline }}>Pack fee: {!order.packaging_charge || Number(order.packaging_charge) === 0 ? 'No' : `₹${order.packaging_charge}`}</Text>
                        <Text style={{ fontSize: 11, color: Colors.outline }}>Delivery: ₹{order.delivery_charge}</Text>
                      </View>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                        <Text style={styles.orderTotalLabel}>Total: <Text style={styles.orderTotalValue}>₹{order.total}</Text></Text>
                        <Text style={styles.paymentMethod}>Payment: {order.payment_method?.toUpperCase() || 'COD'}</Text>
                      </View>
                    </View>

                    <View style={styles.orderActionsRow}>
                      <TouchableOpacity
                        style={styles.detailsBtn}
                        onPress={() => {
                          setSelectedOrder(order);
                          setEditOrderName(order.customer_name || '');
                          setEditOrderPhone(order.customer_phone || '');
                          setEditOrderAddress(order.delivery_address || '');
                          setIsEditingOrder(false);
                          setStatusModalVisible(true);
                        }}
                      >
                        <Text style={styles.detailsBtnText}>⚙️ Manage</Text>
                      </TouchableOpacity>

                      {nextStatus && nextStatusLabel ? (
                        <TouchableOpacity
                          style={styles.advanceBtn}
                          onPress={() => updateOrderStatus(order.id, nextStatus)}
                        >
                          <Text style={styles.advanceBtnText}>{nextStatusLabel}</Text>
                        </TouchableOpacity>
                      ) : null}
                    </View>
                  </View>
                );
              })
            )}
          </View>
        )}

        {adminTab === 'menu' && (
          <View style={styles.menuSection}>
            <View style={styles.menuHeaderRow}>
              <Text style={styles.sectionTitle}>Menu Catalog</Text>
              <TouchableOpacity
                style={styles.addNewItemBtn}
                onPress={() => {
                  setEditingItem({});
                  setMenuModalVisible(true);
                }}
              >
                <Text style={styles.addNewItemBtnText}>+ Add Item</Text>
              </TouchableOpacity>
            </View>

            {menuItems.length === 0 ? (
              <View style={styles.emptyContainer}>
                <Text style={styles.emptyEmoji}>🍽️</Text>
                <Text style={styles.emptyTitle}>Menu is Empty</Text>
                <Text style={styles.emptySubtitle}>Click "+ Add Item" to populate the catalog.</Text>
              </View>
            ) : (
              menuItems.map((item) => (
                <View key={item.id} style={styles.menuItemCard}>
                  <View style={styles.menuItemHeader}>
                    <View style={{ flex: 1 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                        <Text style={{ fontSize: 10, fontWeight: '700', color: item.is_veg ? '#2E7D32' : '#C62828' }}>
                          {item.is_veg ? '🟢 VEG' : '🔴 NON-VEG'}
                        </Text>
                        {item.is_bestseller && (
                          <View style={{ backgroundColor: '#FFF3E0', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 }}>
                            <Text style={{ fontSize: 8, fontWeight: '700', color: '#EF6C00' }}>🔥 BESTSELLER</Text>
                          </View>
                        )}
                        {item.is_todays_special && (
                          <View style={{ backgroundColor: '#FCE4EC', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 }}>
                            <Text style={{ fontSize: 8, fontWeight: '700', color: '#C2185B' }}>🌟 SPECIAL</Text>
                          </View>
                        )}
                      </View>
                      <Text style={styles.menuItemName}>{item.name}</Text>
                      <Text style={styles.menuItemPrice}>₹{item.price}</Text>
                    </View>
                    <TouchableOpacity
                      style={[
                        styles.availabilityToggleBtn,
                        item.is_available ? styles.toggleBtnActive : styles.toggleBtnInactive
                      ]}
                      onPress={() => toggleItemAvailability(item)}
                    >
                      <Text style={[styles.toggleBtnText, { color: item.is_available ? '#2E7D32' : '#C62828' }]}>
                        {item.is_available ? '✅ Available' : '❌ Unavailable'}
                      </Text>
                    </TouchableOpacity>
                  </View>
                  
                  {item.description ? (
                    <Text style={styles.menuItemDescription} numberOfLines={2}>{item.description}</Text>
                  ) : null}

                  {/* Dynamic badges row */}
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4, paddingVertical: 6, borderTopWidth: 1, borderTopColor: 'rgba(255, 107, 53, 0.05)' }}>
                    <Text style={{ fontSize: 11, color: Colors.onSurfaceVariant }}>⏱️ {item.prep_time_mins} min prep</Text>
                    <Text style={{ fontSize: 11, color: Colors.onSurfaceVariant }}>
                      🌶️ {item.spice_level === 0 ? 'Sweet' : item.spice_level === 1 ? 'Mild' : item.spice_level === 2 ? 'Medium-Hot' : 'Extra Hot'}
                    </Text>
                    {item.stock_limit !== undefined && item.stock_limit !== null ? (
                      <Text style={{ fontSize: 11, color: Colors.primary, fontWeight: '600' }}>
                        📊 Stock: {item.stock_limit} plates
                      </Text>
                    ) : (
                      <Text style={{ fontSize: 11, color: '#2E7D32' }}>📊 Stock: Unlimited</Text>
                    )}
                    {item.packaging_charge ? (
                      <Text style={{ fontSize: 11, color: Colors.outline }}>📦 Pack fee: ₹{item.packaging_charge}</Text>
                    ) : null}
                  </View>

                  <View style={styles.menuItemFooter}>
                    <TouchableOpacity
                      style={styles.menuEditBtn}
                      onPress={() => {
                        setEditingItem(item);
                        setMenuModalVisible(true);
                      }}
                    >
                      <Text style={styles.menuEditBtnText}>✏️ Edit Details</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.menuDeleteBtn}
                      onPress={() => deleteMenuItem(item.id)}
                    >
                      <Text style={styles.menuDeleteBtnText}>🗑️ Delete</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ))
            )}
          </View>
        )}

        {/* Padding under scrollview content */}
        <View style={{ height: 120 }} />
      </ScrollView>

      {/* Floating Admin Bottom Navigation Bar */}
      <View style={[styles.adminBottomNav, { height: 64 + insets.bottom, paddingBottom: insets.bottom || 8 }]}>
        <TouchableOpacity
          style={[styles.navItem, adminTab === 'home' && styles.navItemActive]}
          onPress={() => setAdminTab('home')}
        >
          <Text style={[styles.navIcon, adminTab === 'home' && styles.navIconActive]}>🏠</Text>
          <Text style={[styles.navLabel, adminTab === 'home' && styles.navLabelActive]}>Dashboard</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.navItem, adminTab === 'orders' && styles.navItemActive]}
          onPress={() => setAdminTab('orders')}
        >
          <View style={styles.ordersNavIconWrapper}>
            <Text style={[styles.navIcon, adminTab === 'orders' && styles.navIconActive]}>📋</Text>
            {getPendingCount() > 0 && (
              <View style={styles.badgeCount}>
                <Text style={styles.badgeCountText}>{getPendingCount()}</Text>
              </View>
            )}
          </View>
          <Text style={[styles.navLabel, adminTab === 'orders' && styles.navLabelActive]}>Orders</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.navItem, adminTab === 'menu' && styles.navItemActive]}
          onPress={() => setAdminTab('menu')}
        >
          <Text style={[styles.navIcon, adminTab === 'menu' && styles.navIconActive]}>🍽️</Text>
          <Text style={[styles.navLabel, adminTab === 'menu' && styles.navLabelActive]}>Menu</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.navItem, styles.exitNavItem]}
          onPress={() => {
            Alert.alert('Sign Out', 'Are you sure you want to sign out?', [
              { text: 'Cancel', style: 'cancel' },
              {
                text: 'Sign Out',
                style: 'destructive',
                onPress: async () => {
                  await authSessionLogout();
                  router.replace('/');
                }
              }
            ]);
          }}
        >
          <Text style={styles.navIcon}>🚪</Text>
          <Text style={styles.navLabel}>Exit Admin</Text>
        </TouchableOpacity>
      </View>

      {/* Order Status Modal */}
      <Modal visible={statusModalVisible} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { maxHeight: '85%', padding: 0 }]}>
            {/* Header */}
            <View style={{ padding: Spacing.lg, borderBottomWidth: 1, borderBottomColor: '#ECEFF1' }}>
              <Text style={styles.modalTitle}>Order Details & Control</Text>
              <Text style={styles.modalSubtitle}>
                #PW-{selectedOrder?.id ? selectedOrder.id.slice(0, 8).toUpperCase() : ''} • {selectedOrder?.customer_name || ''}
              </Text>
            </View>

            <ScrollView contentContainerStyle={{ padding: Spacing.lg }} showsVerticalScrollIndicator={false}>
              {selectedOrder && (
                <>
                  {/* Customer Quick Contact & Delivery Info */}
                  <View style={{ backgroundColor: '#F8F9FA', padding: Spacing.md, borderRadius: Radius.lg, marginBottom: Spacing.md }}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                      <Text style={{ fontSize: 13, fontWeight: '700', color: Colors.outline }}>CUSTOMER INFORMATION</Text>
                      {!isEditingOrder ? (
                        <TouchableOpacity
                          onPress={() => setIsEditingOrder(true)}
                          style={{ backgroundColor: 'rgba(255, 107, 53, 0.1)', paddingHorizontal: 10, paddingVertical: 4, borderRadius: Radius.sm }}
                        >
                          <Text style={{ fontSize: 11, fontWeight: '700', color: Colors.primary }}>✏️ Edit Info</Text>
                        </TouchableOpacity>
                      ) : null}
                    </View>

                    {isEditingOrder ? (
                      <View style={{ marginTop: 4 }}>
                        <Text style={{ fontSize: 11, fontWeight: '600', color: Colors.outline, marginBottom: 4 }}>CUSTOMER NAME</Text>
                        <TextInput
                          style={styles.modalInput}
                          value={editOrderName}
                          onChangeText={setEditOrderName}
                          placeholder="Customer Name"
                          placeholderTextColor={Colors.outline}
                        />

                        <Text style={{ fontSize: 11, fontWeight: '600', color: Colors.outline, marginBottom: 4 }}>MOBILE NUMBER</Text>
                        <TextInput
                          style={styles.modalInput}
                          value={editOrderPhone}
                          onChangeText={setEditOrderPhone}
                          placeholder="Mobile Number"
                          keyboardType="phone-pad"
                          placeholderTextColor={Colors.outline}
                        />

                        <Text style={{ fontSize: 11, fontWeight: '600', color: Colors.outline, marginBottom: 4 }}>DELIVERY ADDRESS</Text>
                        <TextInput
                          style={[styles.modalInput, { minHeight: 60 }]}
                          value={editOrderAddress}
                          onChangeText={setEditOrderAddress}
                          placeholder="Delivery Address"
                          multiline
                          placeholderTextColor={Colors.outline}
                        />

                        <View style={{ flexDirection: 'row', gap: 10, marginTop: Spacing.xs }}>
                          <TouchableOpacity
                            style={{
                              flex: 1,
                              backgroundColor: Colors.primary,
                              paddingVertical: 10,
                              borderRadius: Radius.md,
                              alignItems: 'center',
                              justifyContent: 'center'
                            }}
                            onPress={saveOrderDetails}
                            disabled={savingOrderDetails}
                          >
                            {savingOrderDetails ? (
                              <ActivityIndicator size="small" color="#FFFFFF" />
                            ) : (
                              <Text style={{ color: '#FFFFFF', fontWeight: '700', fontSize: 13 }}>💾 Save Info</Text>
                            )}
                          </TouchableOpacity>
                          <TouchableOpacity
                            style={{
                              flex: 1,
                              backgroundColor: '#ECEFF1',
                              paddingVertical: 10,
                              borderRadius: Radius.md,
                              alignItems: 'center',
                              justifyContent: 'center'
                            }}
                            onPress={() => {
                              setEditOrderName(selectedOrder.customer_name || '');
                              setEditOrderPhone(selectedOrder.customer_phone || '');
                              setEditOrderAddress(selectedOrder.delivery_address || '');
                              setIsEditingOrder(false);
                            }}
                          >
                            <Text style={{ color: Colors.onBackground, fontWeight: '700', fontSize: 13 }}>Cancel</Text>
                          </TouchableOpacity>
                        </View>
                      </View>
                    ) : (
                      <>
                        <Text style={{ fontSize: 15, fontWeight: '700', color: Colors.onBackground }}>👤 {selectedOrder.customer_name}</Text>
                        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 }}>
                          <Text style={{ fontSize: 14, fontWeight: '600', color: Colors.onBackground }}>📞 {selectedOrder.customer_phone}</Text>
                          <View style={{ flexDirection: 'row', gap: 8 }}>
                            <TouchableOpacity
                              style={{
                                backgroundColor: '#E8F5E9',
                                paddingHorizontal: 12,
                                paddingVertical: 6,
                                borderRadius: Radius.md,
                                flexDirection: 'row',
                                alignItems: 'center',
                                gap: 4
                              }}
                              onPress={() => Linking.openURL(`tel:${selectedOrder.customer_phone}`)}
                            >
                              <Text style={{ fontSize: 11, fontWeight: '700', color: '#2E7D32' }}>📞 Call</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                              style={{
                                backgroundColor: '#E3F2FD',
                                paddingHorizontal: 12,
                                paddingVertical: 6,
                                borderRadius: Radius.md,
                                flexDirection: 'row',
                                alignItems: 'center',
                                gap: 4
                              }}
                              onPress={() => Linking.openURL(`https://wa.me/91${selectedOrder.customer_phone.replace(/[^0-9]/g, '')}`)}
                            >
                              <Text style={{ fontSize: 11, fontWeight: '700', color: '#1565C0' }}>💬 Chat</Text>
                            </TouchableOpacity>
                          </View>
                        </View>
                        <Text style={{ fontSize: 13, color: Colors.onBackground, marginTop: 8, lineHeight: 18 }}>📍 {selectedOrder.delivery_address}</Text>
                      </>
                    )}
                  </View>

                  {/* Order Items & Breakdown */}
                  <View style={{ backgroundColor: '#F8F9FA', padding: Spacing.md, borderRadius: Radius.lg, marginBottom: Spacing.md }}>
                    <Text style={{ fontSize: 13, fontWeight: '700', color: Colors.outline, marginBottom: 6 }}>ORDERED ITEMS</Text>
                    {selectedOrder.order_items && selectedOrder.order_items.map((item) => (
                      <View key={item.id} style={{ flexDirection: 'row', justifyContent: 'space-between', marginVertical: 3 }}>
                        <Text style={{ fontSize: 14, color: Colors.onBackground }}>
                          🟢 {item.quantity}x {item.item_name}
                        </Text>
                        <Text style={{ fontSize: 14, fontWeight: '600', color: Colors.onBackground }}>
                          ₹{Number(item.item_price) * item.quantity}
                        </Text>
                      </View>
                    ))}
                    
                    <View style={{ borderTopWidth: 1, borderTopColor: '#ECEFF1', marginTop: 10, paddingTop: 10 }}>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginVertical: 2 }}>
                        <Text style={{ fontSize: 13, color: Colors.outline }}>Subtotal</Text>
                        <Text style={{ fontSize: 13, color: Colors.outline }}>₹{selectedOrder.subtotal}</Text>
                      </View>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginVertical: 2 }}>
                        <Text style={{ fontSize: 13, color: Colors.outline }}>Packaging Charges</Text>
                        <Text style={{ fontSize: 13, color: Colors.outline }}>{!selectedOrder.packaging_charge || Number(selectedOrder.packaging_charge) === 0 ? 'No' : `₹${selectedOrder.packaging_charge}`}</Text>
                      </View>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginVertical: 2 }}>
                        <Text style={{ fontSize: 13, color: Colors.outline }}>Delivery Charges</Text>
                        <Text style={{ fontSize: 13, color: Colors.outline }}>₹{selectedOrder.delivery_charge}</Text>
                      </View>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginVertical: 2, marginTop: 4 }}>
                        <Text style={{ fontSize: 15, fontWeight: '700', color: Colors.onBackground }}>Grand Total</Text>
                        <Text style={{ fontSize: 15, fontWeight: '800', color: Colors.primary }}>₹{selectedOrder.total}</Text>
                      </View>
                    </View>
                  </View>

                  {/* Special Notes */}
                  {selectedOrder.notes && selectedOrder.notes.trim() !== '' ? (
                    <View style={{ backgroundColor: '#FFF9C4', padding: Spacing.md, borderRadius: Radius.lg, marginBottom: Spacing.md }}>
                      <Text style={{ fontSize: 13, fontWeight: '700', color: '#F57F17' }}>⚠️ CUSTOMER INSTRUCTIONS</Text>
                      <Text style={{ fontSize: 14, color: '#F57F17', marginTop: 4, fontWeight: '500' }}>"{selectedOrder.notes}"</Text>
                    </View>
                  ) : null}
                </>
              )}

              {/* Status Update Options */}
              <Text style={{ fontSize: 13, fontWeight: '700', color: Colors.outline, marginBottom: 8 }}>CHANGE STATUS</Text>
              {STATUS_OPTIONS.map((option) => (
                <TouchableOpacity
                  key={option.key}
                  style={[
                    styles.statusOption,
                    selectedOrder?.status === option.key && styles.statusOptionCurrent,
                  ]}
                  onPress={() => {
                    if (selectedOrder) updateOrderStatus(selectedOrder.id, option.key);
                  }}
                >
                  <Text style={styles.statusOptionIcon}>{option.icon}</Text>
                  <Text style={styles.statusOptionLabel}>{option.label}</Text>
                  {selectedOrder?.status === option.key && (
                    <Text style={styles.currentBadge}>Current</Text>
                  )}
                </TouchableOpacity>
              ))}

              {/* ETA Adjuster - only show if status is received, preparing, or packed */}
              {selectedOrder && !['delivered', 'cancelled', 'out_for_delivery'].includes(selectedOrder.status) && (
                <View style={styles.etaContainer}>
                  <Text style={styles.etaTitle}>⏱️ Adjust Prep Time: {selectedOrder.estimated_delivery_mins || 30} mins</Text>
                  <View style={styles.etaButtonsRow}>
                    {[15, 30, 45, 60].map((mins) => {
                      const isSelected = selectedOrder.estimated_delivery_mins === mins;
                      return (
                        <TouchableOpacity
                          key={mins}
                          style={[styles.etaButton, isSelected && styles.etaButtonActive]}
                          onPress={() => updateOrderEta(selectedOrder.id, mins)}
                        >
                          <Text style={[styles.etaButtonText, isSelected && styles.etaButtonTextActive]}>
                            {mins}m
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>
              )}

              <TouchableOpacity
                style={[styles.modalDeleteBtn, { marginTop: Spacing.md }]}
                onPress={() => {
                  if (selectedOrder) deleteOrder(selectedOrder.id);
                }}
              >
                <Text style={styles.modalDeleteBtnText}>🗑️ Delete Order Permanently</Text>
              </TouchableOpacity>
            </ScrollView>

            {/* Modal Bottom Buttons */}
            <View style={{ padding: Spacing.md, borderTopWidth: 1, borderTopColor: '#ECEFF1', flexDirection: 'row', gap: 12, backgroundColor: '#FFFFFF' }}>
              <TouchableOpacity
                style={{
                  flex: 1.2,
                  backgroundColor: Colors.primary,
                  borderRadius: Radius.lg,
                  paddingVertical: 12,
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexDirection: 'row',
                  gap: 6
                }}
                onPress={() => {
                  if (selectedOrder) exportOrderPdf(selectedOrder);
                }}
              >
                <Text style={{ color: '#FFFFFF', fontWeight: '700', fontSize: 14 }}>📄 Download Bill</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalCloseBtn, { flex: 1, margin: 0 }]}
                onPress={() => setStatusModalVisible(false)}
              >
                <Text style={styles.modalCloseBtnText}>Close</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Menu Item Modal */}
      <Modal visible={menuModalVisible} transparent={false} animationType="slide">
        <SafeAreaView style={{ flex: 1, backgroundColor: Colors.background }} edges={['top', 'bottom']}>
          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
            style={{ flex: 1 }}
          >
            {/* Immersive Header */}
            <View style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              paddingHorizontal: Spacing.xl,
              paddingVertical: Spacing.md,
              borderBottomWidth: 1,
              borderBottomColor: 'rgba(255, 107, 53, 0.08)',
              backgroundColor: '#FFFFFF'
            }}>
              <TouchableOpacity
                onPress={() => {
                  setMenuModalVisible(false);
                  setEditingItem({});
                }}
                style={{ paddingHorizontal: 12, paddingVertical: 6 }}
              >
                <Text style={{ fontSize: 16, fontWeight: '700', color: Colors.primary }}>Cancel</Text>
              </TouchableOpacity>
              <Text style={{ fontSize: 17, fontWeight: '800', color: Colors.onBackground }}>
                {editingItem.id ? 'Edit Menu Item' : 'Add Menu Item'}
              </Text>
              <TouchableOpacity
                onPress={saveMenuItem}
                style={{ backgroundColor: Colors.primary, paddingHorizontal: 16, paddingVertical: 6, borderRadius: Radius.full }}
              >
                <Text style={{ fontSize: 13, fontWeight: '700', color: '#FFFFFF' }}>Save</Text>
              </TouchableOpacity>
            </View>

            {/* Scrollable Form */}
            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={{ padding: Spacing.xl, paddingBottom: 60 }}
              style={{ flex: 1 }}
            >
              <Text style={styles.formInputLabel}>ITEM NAME</Text>
              <TextInput
                style={styles.modalInput}
                placeholder="e.g. Special Poori Sabzi"
                placeholderTextColor={Colors.outline}
                value={editingItem.name || ''}
                onChangeText={(text) => setEditingItem({ ...editingItem, name: text })}
              />

              <Text style={styles.formInputLabel}>DESCRIPTION</Text>
              <TextInput
                style={styles.modalInput}
                placeholder="Describe the dish flavors and inclusions"
                placeholderTextColor={Colors.outline}
                value={editingItem.description || ''}
                onChangeText={(text) => setEditingItem({ ...editingItem, description: text })}
                multiline
              />
              <Text style={styles.formInputLabel}>CATEGORY</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: 8, paddingVertical: 4, marginBottom: Spacing.md }}
              >
                {categories.map((cat) => {
                  const isSelected = editingItem.category_id === cat.id || (!editingItem.category_id && categories[0]?.id === cat.id);
                  return (
                    <TouchableOpacity
                      key={cat.id}
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: 6,
                        paddingHorizontal: 12,
                        paddingVertical: 8,
                        borderRadius: Radius.lg,
                        borderWidth: 1.5,
                        borderColor: isSelected ? Colors.primary : '#ECEFF1',
                        backgroundColor: isSelected ? 'rgba(255, 107, 53, 0.05)' : '#FFFFFF'
                      }}
                      onPress={() => setEditingItem({ ...editingItem, category_id: cat.id })}
                    >
                      <Text style={{ fontSize: 14 }}>{cat.icon}</Text>
                      <Text style={{ fontSize: 13, fontWeight: isSelected ? '700' : '500', color: isSelected ? Colors.primary : Colors.onBackground }}>
                        {cat.name}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
              <View style={{ flexDirection: 'row', gap: 12 }}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.formInputLabel}>PRICE (₹)</Text>
                  <TextInput
                    style={styles.modalInput}
                    placeholder="120"
                    placeholderTextColor={Colors.outline}
                    value={editingItem.price?.toString() || ''}
                    onChangeText={(text) => setEditingItem({ ...editingItem, price: parseFloat(text) || 0 })}
                    keyboardType="numeric"
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.formInputLabel}>PREP TIME (MINS)</Text>
                  <TextInput
                    style={styles.modalInput}
                    placeholder="20"
                    placeholderTextColor={Colors.outline}
                    value={editingItem.prep_time_mins?.toString() || ''}
                    onChangeText={(text) => setEditingItem({ ...editingItem, prep_time_mins: parseInt(text) || 0 })}
                    keyboardType="numeric"
                  />
                </View>
              </View>

              <View style={{ flexDirection: 'row', gap: 12 }}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.formInputLabel}>STOCK LIMIT (QTY)</Text>
                  <TextInput
                    style={styles.modalInput}
                    placeholder="Unlimited"
                    placeholderTextColor={Colors.outline}
                    value={editingItem.stock_limit !== undefined && editingItem.stock_limit !== null ? editingItem.stock_limit.toString() : ''}
                    onChangeText={(text) => setEditingItem({ ...editingItem, stock_limit: text ? parseInt(text) : null })}
                    keyboardType="numeric"
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.formInputLabel}>PACKAGING FEE (₹)</Text>
                  <TextInput
                    style={styles.modalInput}
                    placeholder="0"
                    placeholderTextColor={Colors.outline}
                    value={editingItem.packaging_charge?.toString() || ''}
                    onChangeText={(text) => setEditingItem({ ...editingItem, packaging_charge: parseFloat(text) || 0 })}
                    keyboardType="numeric"
                  />
                </View>
              </View>

              <Text style={styles.formInputLabel}>IMAGE URL</Text>
              <TextInput
                style={styles.modalInput}
                placeholder="Paste Image URL"
                placeholderTextColor={Colors.outline}
                value={editingItem.image_url || ''}
                onChangeText={(text) => setEditingItem({ ...editingItem, image_url: text })}
              />

              <Text style={styles.formInputLabel}>SPICE LEVEL</Text>
              <View style={styles.spiceButtonsRow}>
                {['Sweet', 'Mild', 'Medium', 'Hot'].map((label, idx) => {
                  const currentSpice = editingItem.spice_level ?? 1;
                  const isActive = currentSpice === idx;
                  return (
                    <TouchableOpacity
                      key={idx}
                      style={[styles.spiceLvlBtn, isActive && styles.spiceLvlBtnActive]}
                      onPress={() => setEditingItem({ ...editingItem, spice_level: idx })}
                    >
                      <Text style={[styles.spiceLvlBtnText, isActive && styles.spiceLvlBtnTextActive]}>
                        {label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <View style={styles.switchContainer}>
                <Text style={styles.switchLabel}>🥦 Is Vegetarian Item</Text>
                <Switch
                  value={editingItem.is_veg ?? true}
                  onValueChange={(val) => setEditingItem({ ...editingItem, is_veg: val })}
                  trackColor={{ false: '#ECEFF1', true: '#C8E6C9' }}
                  thumbColor={editingItem.is_veg ?? true ? '#2E7D32' : '#90A4AE'}
                />
              </View>

              <View style={styles.switchContainer}>
                <Text style={styles.switchLabel}>★ Mark as Bestseller</Text>
                <Switch
                  value={editingItem.is_bestseller ?? false}
                  onValueChange={(val) => setEditingItem({ ...editingItem, is_bestseller: val })}
                  trackColor={{ false: '#ECEFF1', true: '#FFE082' }}
                  thumbColor={editingItem.is_bestseller ?? false ? '#FFB300' : '#90A4AE'}
                />
              </View>

              <View style={styles.switchContainer}>
                <Text style={styles.switchLabel}>🔥 Today's Special Item</Text>
                <Switch
                  value={editingItem.is_todays_special ?? false}
                  onValueChange={(val) => setEditingItem({ ...editingItem, is_todays_special: val })}
                  trackColor={{ false: '#ECEFF1', true: '#F8BBD0' }}
                  thumbColor={editingItem.is_todays_special ?? false ? '#D81B60' : '#90A4AE'}
                />
              </View>
            </ScrollView>
          </KeyboardAvoidingView>
        </SafeAreaView>
      </Modal>

      {/* Calendar Picker Modal */}
      <Modal
        visible={calendarVisible}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setCalendarVisible(false)}
      >
        <View style={styles.calendarModalOverlay}>
          <View style={styles.calendarModalContent}>
            {/* Header */}
            <View style={styles.calendarHeader}>
              <TouchableOpacity onPress={handlePrevMonth} style={styles.calendarMonthArrow}>
                <Text style={styles.calendarArrowText}>◀</Text>
              </TouchableOpacity>
              <Text style={styles.calendarMonthTitle}>
                {new Date(currentCalendarYear, currentCalendarMonth).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}
              </Text>
              <TouchableOpacity onPress={handleNextMonth} style={styles.calendarMonthArrow}>
                <Text style={styles.calendarArrowText}>▶</Text>
              </TouchableOpacity>
            </View>

            {/* Weekday Labels */}
            <View style={styles.weekdayRow}>
              {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map((d) => (
                <Text key={d} style={styles.weekdayLabel}>{d}</Text>
              ))}
            </View>

            {/* Days Grid */}
            <View style={styles.daysGrid}>
              {renderCalendarDays()}
            </View>

            {/* Footer Buttons */}
            <View style={styles.calendarFooter}>
              <TouchableOpacity
                style={styles.calendarClearBtn}
                onPress={() => {
                  setSelectedDate('all');
                  setCalendarVisible(false);
                }}
              >
                <Text style={styles.calendarClearBtnText}>Clear Filter</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.calendarCloseBtn}
                onPress={() => setCalendarVisible(false)}
              >
                <Text style={styles.calendarCloseBtnText}>Close</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FFF8F5' },
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#FFF8F5' },
  loadingText: { marginTop: Spacing.md, fontSize: 16, color: Colors.primaryDark, fontWeight: '600' },
  
  // Header
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.xl,
    paddingVertical: Spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 107, 53, 0.1)',
    backgroundColor: '#FFFFFF',
  },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  headerEmoji: { fontSize: 24 },
  headerTitle: { fontSize: 20, fontWeight: '800', color: Colors.primary },
  storeStatusWrapper: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  storeStatusText: { fontSize: 11, fontWeight: '600', color: Colors.onSurfaceVariant },
  
  // Content Sections
  scrollContent: { paddingHorizontal: Spacing.xl, paddingTop: Spacing.md },
  dashboardSection: { gap: Spacing.lg },
  dashboardTitleSection: { marginBottom: Spacing.xs },
  dashboardTitle: { fontSize: 24, fontWeight: '800', color: Colors.onBackground },
  dashboardSubtitle: { fontSize: 14, color: Colors.onSurfaceVariant, marginTop: 2 },
  
  // Bento Grid
  statsContainer: { gap: Spacing.md },
  bentoGrid: { flexDirection: 'row', gap: Spacing.md },
  bentoCol: { flex: 1, gap: Spacing.md },
  noDataText: {
    fontSize: 14,
    color: Colors.onSurfaceVariant,
    textAlign: 'center',
    paddingVertical: Spacing.md,
    fontStyle: 'italic',
  },
  bentoCard: {
    borderRadius: Radius.xl,
    padding: Spacing.md,
    justifyContent: 'space-between',
    borderWidth: 1,
    shadowColor: Colors.shadowOrange,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05,
    shadowRadius: 10,
    elevation: 2,
  },
  bentoCardMini: {
    paddingHorizontal: 8,
    paddingVertical: 12,
    borderRadius: Radius.lg,
  },
  bentoCardPrimary: {
    backgroundColor: '#FFFFFF',
    borderColor: 'rgba(255, 107, 53, 0.15)',
  },
  bentoCardWarning: {
    backgroundColor: '#FFFFFF',
    borderColor: 'rgba(255, 217, 125, 0.3)',
  },
  bentoCardSuccess: {
    backgroundColor: '#FFFFFF',
    borderColor: 'rgba(76, 175, 80, 0.2)',
  },
  bentoCardDanger: {
    backgroundColor: '#FFFFFF',
    borderColor: 'rgba(244, 67, 54, 0.2)',
  },
  bentoCardRevenue: {
    flex: 1,
    backgroundColor: Colors.primary,
    borderColor: Colors.primary,
    borderRadius: Radius.xl,
    padding: Spacing.md,
    justifyContent: 'space-between',
    shadowColor: Colors.primary,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.15,
    shadowRadius: 12,
    elevation: 4,
  },
  bentoCardHeader: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: Spacing.xs },
  bentoCardHeaderMini: { flexDirection: 'row', alignItems: 'center', gap: 4, marginBottom: 4 },
  bentoCardIcon: { fontSize: 16 },
  bentoCardLabel: { fontSize: 10, fontWeight: '700', color: Colors.outline, letterSpacing: 0.5 },
  bentoCardLabelMini: { fontSize: 8.5, fontWeight: '700', color: Colors.outline, letterSpacing: 0.2 },
  bentoRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  bentoCardValue: { fontSize: 26, fontWeight: '800', color: Colors.onBackground },
  bentoCardValueMini: { fontSize: 22, fontWeight: '800', color: Colors.onBackground },
  bentoCardValueBig: { fontSize: 32, fontWeight: '800', color: '#FFFFFF', marginVertical: Spacing.sm },
  bentoActionLink: { alignSelf: 'flex-start', marginTop: Spacing.sm },
  bentoActionLinkText: { fontSize: 12, fontWeight: '700', color: '#FFDBD0' },
  badgeWarning: { backgroundColor: '#FFF2CC', paddingHorizontal: 6, paddingVertical: 2, borderRadius: Radius.md },
  badgeWarningText: { fontSize: 9, fontWeight: '700', color: '#D49A00' },
  
  // Analytics Cards
  analyticsCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: Radius.xl,
    padding: Spacing.lg,
    borderWidth: 1,
    borderColor: 'rgba(255, 107, 53, 0.08)',
    shadowColor: Colors.shadowOrange,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 2,
    gap: Spacing.md,
  },
  analyticsHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  analyticsTitle: { fontSize: 16, fontWeight: '700', color: Colors.onBackground },
  analyticsGrowth: { fontSize: 13, fontWeight: '700', color: Colors.primary },
  
  // Chart (Mock/Real bar representation)
  chartContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    height: 140,
    paddingTop: Spacing.md,
    paddingHorizontal: Spacing.xs,
  },
  chartBarWrapper: { alignItems: 'center', flex: 1, justifyContent: 'flex-end' },
  chartBar: {
    width: 14,
    backgroundColor: Colors.primaryContainer,
    borderTopLeftRadius: Radius.full,
    borderTopRightRadius: Radius.full,
  },
  chartBarLabel: { fontSize: 10, color: Colors.onSurfaceVariant, marginTop: 6, fontWeight: '600' },
  chartBarAmount: { fontSize: 9, fontWeight: '600', color: Colors.onSurfaceVariant, marginBottom: 4 },
  chartBarAmountSelected: { color: Colors.primary, fontWeight: '700' },
  selectedDayRevenueText: {
    fontSize: 13,
    color: Colors.primary,
    marginTop: 2,
    fontWeight: '600',
  },
  boldAmount: {
    fontWeight: '800',
    color: Colors.onBackground,
  },
  chartBarSelected: {
    backgroundColor: Colors.primary,
  },
  chartBarLabelSelected: {
    color: Colors.primary,
    fontWeight: '700',
  },

  // Top items lists
  topItemsList: { gap: Spacing.md },
  topItemRow: { gap: 6 },
  topItemHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  topItemName: { fontSize: 13, fontWeight: '600', color: Colors.onBackground },
  topItemSales: { fontSize: 12, color: Colors.onSurfaceVariant, fontWeight: '500' },
  progressBarBg: { height: 6, backgroundColor: Colors.surfaceContainer, borderRadius: Radius.full, overflow: 'hidden' },
  progressBarFill: { height: '100%', borderRadius: Radius.full },
  
  // Small Bento Stats Row
  bentoStatsRow: { flexDirection: 'row', gap: Spacing.md },
  smallBentoCard: {
    flex: 1,
    backgroundColor: 'rgba(255, 107, 53, 0.03)',
    borderRadius: Radius.xl,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: 'rgba(255, 107, 53, 0.08)',
  },
  smallBentoLabel: { fontSize: 9, fontWeight: '700', color: Colors.outline, letterSpacing: 0.5, marginBottom: 4 },
  smallBentoValue: { fontSize: 20, fontWeight: '800', color: Colors.onBackground },
  smallBentoGrowth: { fontSize: 11, color: '#765B06', marginTop: 4, fontWeight: '600' },
  smallBentoGrowthGreen: { fontSize: 11, color: '#2E7D32', marginTop: 4, fontWeight: '600' },

  // Real-time Toast
  toastBanner: {
    position: 'absolute',
    top: 70,
    left: 16,
    right: 16,
    backgroundColor: '#1E1E24',
    borderRadius: Radius.lg,
    padding: 14,
    zIndex: 9999,
    flexDirection: 'row',
    alignItems: 'center',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.3,
    shadowRadius: 10,
    elevation: 8,
    borderLeftWidth: 4,
    borderLeftColor: Colors.primary,
  },
  toastContent: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  toastBell: {
    fontSize: 22,
    marginRight: 12,
  },
  toastTextWrapper: {
    flex: 1,
  },
  toastTitle: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  toastSubtitle: {
    color: '#A0A0A5',
    fontSize: 12,
    marginTop: 2,
  },
  toastActionText: {
    color: Colors.primary,
    fontWeight: '800',
    fontSize: 13,
    marginLeft: 8,
  },
  
  // ETA Adjuster
  etaContainer: {
    marginTop: Spacing.md,
    marginBottom: Spacing.sm,
    backgroundColor: '#F9F9F9',
    borderRadius: Radius.lg,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: '#ECECEC',
  },
  etaTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.onBackground,
    marginBottom: Spacing.sm,
  },
  etaButtonsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
  },
  etaButton: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#D0D0D0',
    borderRadius: Radius.md,
    paddingVertical: 10,
    alignItems: 'center',
  },
  etaButtonActive: {
    backgroundColor: Colors.primary,
    borderColor: Colors.primary,
  },
  etaButtonText: {
    fontSize: 13,
    fontWeight: '600',
    color: Colors.onBackground,
  },
  etaButtonTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },

  // Search Bar
  searchBarContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: 'rgba(255, 107, 53, 0.15)',
    paddingHorizontal: Spacing.md,
    height: 48,
    shadowColor: Colors.shadowOrange,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.03,
    shadowRadius: 6,
    elevation: 1,
    marginBottom: Spacing.sm,
  },
  searchIcon: {
    fontSize: 16,
    marginRight: 8,
    color: Colors.outline,
  },
  searchBarInput: {
    flex: 1,
    fontSize: 14,
    color: Colors.onBackground,
    height: '100%',
    padding: 0,
  },
  clearSearchBtn: {
    padding: 4,
  },
  clearSearchText: {
    fontSize: 16,
    color: Colors.outline,
    fontWeight: 'bold',
  },

  // Orders Tab
  ordersSection: { gap: Spacing.md },
  sectionTitle: { fontSize: 20, fontWeight: '800', color: Colors.onBackground, marginBottom: Spacing.xs },
  
  // Date Filter Styles
  dateFilterContainer: { marginBottom: Spacing.xs },
  filterSectionLabel: { fontSize: 11, fontWeight: '700', color: Colors.outline, marginBottom: 8, textTransform: 'uppercase', letterSpacing: 0.5 },
  dateFilterScroll: { gap: 8, paddingBottom: 4 },
  dateFilterChip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: Radius.lg,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: Colors.outlineVariant,
  },
  dateFilterChipActive: {
    backgroundColor: 'rgba(255, 107, 53, 0.08)',
    borderColor: Colors.primary,
  },
  dateFilterChipText: { fontSize: 13, fontWeight: '600', color: Colors.onSurfaceVariant },
  dateFilterChipTextActive: { color: Colors.primary, fontWeight: '700' },

  // Date Filter Header and Button
  dateFilterHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: Spacing.sm },
  calendarTriggerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: Radius.md,
    backgroundColor: 'rgba(255, 107, 53, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255, 107, 53, 0.2)',
  },
  calendarTriggerBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.primary,
  },

  // Calendar Modal Styles
  calendarModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: Spacing.xl,
  },
  calendarModalContent: {
    width: '100%',
    maxWidth: 340,
    backgroundColor: '#FFFFFF',
    borderRadius: Radius.xl,
    padding: Spacing.xl,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.15,
    shadowRadius: 20,
    elevation: 8,
  },
  calendarHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.lg,
  },
  calendarMonthArrow: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 107, 53, 0.05)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  calendarArrowText: {
    fontSize: 12,
    color: Colors.primary,
    fontWeight: 'bold',
  },
  calendarMonthTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: Colors.onBackground,
  },
  weekdayRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: Spacing.xs,
  },
  weekdayLabel: {
    width: 36,
    textAlign: 'center',
    fontSize: 12,
    fontWeight: '700',
    color: Colors.outline,
  },
  daysGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 8,
  },
  calendarDayCell: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  calendarDayCellEmpty: {
    width: 36,
    height: 36,
  },
  calendarDayCellSelected: {
    backgroundColor: Colors.primary,
  },
  calendarDayCellToday: {
    borderWidth: 1.5,
    borderColor: Colors.primary,
  },
  calendarDayCellDisabled: {
    opacity: 0.25,
  },
  calendarDayText: {
    fontSize: 13,
    fontWeight: '600',
    color: Colors.onBackground,
  },
  calendarDayTextSelected: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  calendarDayTextToday: {
    color: Colors.primary,
    fontWeight: '700',
  },
  calendarDayTextDisabled: {
    color: Colors.outline,
  },
  calendarFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: Spacing.xl,
    borderTopWidth: 1,
    borderTopColor: Colors.outlineVariant,
    paddingTop: Spacing.md,
  },
  calendarClearBtn: {
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: Radius.lg,
    backgroundColor: Colors.outlineVariant,
  },
  calendarClearBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: Colors.onSurfaceVariant,
  },
  calendarCloseBtn: {
    paddingVertical: 10,
    paddingHorizontal: 20,
    borderRadius: Radius.lg,
    backgroundColor: Colors.primary,
  },
  calendarCloseBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },

  filterScroll: { gap: 8, paddingBottom: 4 },
  filterChip: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: Radius.full,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: 'rgba(255, 107, 53, 0.15)',
  },
  filterChipActive: {
    backgroundColor: Colors.primary,
    borderColor: Colors.primary,
  },
  filterChipText: { fontSize: 13, fontWeight: '600', color: Colors.onSurfaceVariant },
  filterChipTextActive: { color: '#FFFFFF', fontWeight: '700' },
  
  // Order Card
  orderCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: Radius.xl,
    padding: Spacing.lg,
    borderWidth: 1,
    borderColor: 'rgba(255, 107, 53, 0.08)',
    borderLeftWidth: 4,
    shadowColor: Colors.shadowOrange,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.03,
    shadowRadius: 8,
    elevation: 2,
    gap: Spacing.md,
  },
  orderCardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  orderIdText: { fontSize: 16, fontWeight: '700', color: Colors.onBackground },
  orderTimeText: { fontSize: 11, color: Colors.outline, marginTop: 2 },
  statusBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: Radius.full },
  statusBadgeText: { fontSize: 11, fontWeight: '700' },
  customerInfoBlock: { gap: 3 },
  customerName: { fontSize: 14, fontWeight: '700', color: Colors.onBackground },
  customerPhone: { fontSize: 12, color: Colors.onSurfaceVariant },
  customerAddress: { fontSize: 12, color: Colors.onSurfaceVariant },
  itemsBlock: {
    backgroundColor: '#FFFBF9',
    borderRadius: Radius.lg,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: 'rgba(255, 107, 53, 0.05)',
  },
  itemsBlockTitle: { fontSize: 12, fontWeight: '700', color: Colors.onBackground, marginBottom: 4 },
  itemText: { fontSize: 12, color: Colors.onSurfaceVariant, marginLeft: 4 },
  notesWarningBanner: {
    backgroundColor: '#FFF2CC',
    borderRadius: Radius.md,
    padding: 8,
    borderWidth: 1,
    borderColor: '#FFE082',
  },
  notesWarningText: { fontSize: 11, color: '#7F5F00', fontWeight: '600' },
  orderFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: '#FFF0EA',
    paddingTop: Spacing.sm,
  },
  orderTotalLabel: { fontSize: 13, color: Colors.outline },
  orderTotalValue: { fontSize: 18, fontWeight: '800', color: Colors.primaryDark },
  paymentMethod: { fontSize: 11, fontWeight: '600', color: Colors.onSurfaceVariant },
  orderActionsRow: { flexDirection: 'row', gap: 10, marginTop: Spacing.xs },
  detailsBtn: {
    flex: 1,
    borderWidth: 1,
    borderColor: 'rgba(255, 107, 53, 0.3)',
    borderRadius: Radius.full,
    paddingVertical: 10,
    alignItems: 'center',
  },
  detailsBtnText: { fontSize: 13, color: Colors.primary, fontWeight: '600' },
  advanceBtn: {
    flex: 1.5,
    backgroundColor: Colors.primary,
    borderRadius: Radius.full,
    paddingVertical: 10,
    alignItems: 'center',
    shadowColor: Colors.primary,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 4,
    elevation: 2,
  },
  advanceBtnText: { fontSize: 13, color: '#FFFFFF', fontWeight: '700' },

  // Menu Management Section
  menuSection: { gap: Spacing.md },
  menuHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: Spacing.xs },
  addNewItemBtn: { backgroundColor: Colors.primary, borderRadius: Radius.full, paddingHorizontal: 16, paddingVertical: 8 },
  addNewItemBtnText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  menuItemCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: Radius.xl,
    padding: Spacing.lg,
    borderWidth: 1,
    borderColor: 'rgba(255, 107, 53, 0.08)',
    shadowColor: Colors.shadowOrange,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.03,
    shadowRadius: 8,
    elevation: 2,
    gap: 8,
  },
  menuItemHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  menuItemName: { fontSize: 16, fontWeight: '700', color: Colors.onBackground },
  menuItemPrice: { fontSize: 14, fontWeight: '700', color: Colors.primaryDark, marginTop: 2 },
  menuItemDescription: { fontSize: 12, color: Colors.onSurfaceVariant, lineHeight: 16 },
  availabilityToggleBtn: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: Radius.full, borderWidth: 1 },
  toggleBtnActive: { backgroundColor: '#E8F5E9', borderColor: '#C8E6C9' },
  toggleBtnInactive: { backgroundColor: '#FFEBEE', borderColor: '#FFCDD2' },
  toggleBtnText: { fontSize: 11, fontWeight: '700' },
  menuItemFooter: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 12,
    borderTopWidth: 1,
    borderTopColor: '#FFF0EA',
    paddingTop: 8,
    marginTop: 4,
  },
  menuEditBtn: { paddingVertical: 6, paddingHorizontal: 12, borderRadius: Radius.full, borderWidth: 1, borderColor: Colors.outlineVariant },
  menuEditBtnText: { fontSize: 12, color: Colors.primary, fontWeight: '600' },
  menuDeleteBtn: { paddingVertical: 6, paddingHorizontal: 12, borderRadius: Radius.full, borderWidth: 1, borderColor: '#FFCDD2', backgroundColor: '#FFEBEE' },
  menuDeleteBtnText: { fontSize: 12, color: '#C62828', fontWeight: '600' },

  // Bottom Navigation Bar
  adminBottomNav: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 70,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 107, 53, 0.1)',
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
    paddingBottom: 10,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 10,
  },
  navItem: { alignItems: 'center', justifyContent: 'center', paddingVertical: 6, paddingHorizontal: 12, borderRadius: Radius.lg },
  navItemActive: { backgroundColor: 'rgba(255, 107, 53, 0.06)' },
  exitNavItem: { borderLeftWidth: 1, borderLeftColor: 'rgba(0,0,0,0.05)' },
  navIcon: { fontSize: 20, color: Colors.outline },
  navIconActive: { color: Colors.primary },
  navLabel: { fontSize: 10, fontWeight: '600', color: Colors.outline, marginTop: 2 },
  navLabelActive: { color: Colors.primary, fontWeight: '700' },
  ordersNavIconWrapper: { position: 'relative' },
  badgeCount: {
    position: 'absolute',
    top: -4,
    right: -10,
    backgroundColor: Colors.primary,
    borderRadius: Radius.full,
    paddingHorizontal: 4,
    paddingVertical: 1,
    minWidth: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeCountText: { color: '#FFFFFF', fontSize: 9, fontWeight: '700' },

  // Empty Containers
  emptyContainer: { alignItems: 'center', justifyContent: 'center', paddingVertical: Spacing.xxl * 1.5, gap: Spacing.sm },
  emptyEmoji: { fontSize: 48, opacity: 0.6 },
  emptyTitle: { fontSize: 16, fontWeight: '700', color: Colors.onBackground },
  emptySubtitle: { fontSize: 12, color: Colors.onSurfaceVariant, textAlign: 'center', paddingHorizontal: Spacing.xxl },

  // Modals
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  modalContent: { backgroundColor: '#FFFFFF', borderTopLeftRadius: Radius.xl, borderTopRightRadius: Radius.xl, padding: Spacing.xxl },
  modalTitle: { fontSize: 20, fontWeight: '800', color: Colors.onBackground, marginBottom: 4 },
  modalSubtitle: { fontSize: 13, color: Colors.onSurfaceVariant, marginBottom: Spacing.xl },
  statusOption: { flexDirection: 'row', alignItems: 'center', paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: Colors.surfaceContainer, gap: 12 },
  statusOptionCurrent: { backgroundColor: 'rgba(255, 107, 53, 0.08)', marginHorizontal: -Spacing.xxl, paddingHorizontal: Spacing.xxl, borderRadius: 0 },
  statusOptionIcon: { fontSize: 24 },
  statusOptionLabel: { fontSize: 16, fontWeight: '600', color: Colors.onBackground, flex: 1 },
  currentBadge: { fontSize: 11, fontWeight: '700', color: Colors.primary, backgroundColor: Colors.primaryContainer, paddingHorizontal: 8, paddingVertical: 2, borderRadius: Radius.full },
  modalDeleteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFEBEE',
    borderRadius: Radius.lg,
    paddingVertical: 12,
    marginTop: Spacing.xl,
    borderWidth: 1,
    borderColor: '#FFCDD2',
  },
  modalDeleteBtnText: { fontSize: 15, fontWeight: '700', color: '#C62828' },
  modalCloseBtn: { marginTop: Spacing.md, paddingVertical: 14, alignItems: 'center' },
  modalCloseBtnText: { fontSize: 16, fontWeight: '600', color: Colors.outline },
  modalInput: { backgroundColor: Colors.surfaceContainer, borderRadius: Radius.lg, paddingHorizontal: Spacing.lg, paddingVertical: 12, fontSize: 15, color: Colors.onBackground, marginBottom: Spacing.md },
  modalBtns: { flexDirection: 'row', gap: 12, marginTop: Spacing.md },
  modalCancelBtn: { flex: 1, borderWidth: 1, borderColor: Colors.outlineVariant, borderRadius: Radius.full, paddingVertical: 12, alignItems: 'center' },
  modalCancelText: { fontSize: 15, fontWeight: '600', color: Colors.onSurfaceVariant },
  modalSaveBtn: { flex: 1, backgroundColor: Colors.primary, borderRadius: Radius.full, paddingVertical: 12, alignItems: 'center' },
  modalSaveText: { fontSize: 15, fontWeight: '700', color: '#FFFFFF' },
  formInputLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: Colors.outline,
    marginBottom: 6,
    letterSpacing: 1,
  },
  spiceButtonsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: Spacing.md,
    width: '100%',
  },
  spiceLvlBtn: {
    flex: 1,
    borderWidth: 1,
    borderColor: Colors.outlineVariant,
    borderRadius: Radius.lg,
    paddingVertical: 10,
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
  },
  spiceLvlBtnActive: {
    borderColor: Colors.primary,
    backgroundColor: 'rgba(255, 107, 53, 0.08)',
  },
  spiceLvlBtnText: {
    fontSize: 11,
    fontWeight: '600',
    color: Colors.onSurfaceVariant,
  },
  spiceLvlBtnTextActive: {
    color: Colors.primary,
    fontWeight: '700',
  },
  switchContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    width: '100%',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(0, 0, 0, 0.05)',
    marginBottom: Spacing.xs,
  },
  switchLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: Colors.onBackground,
  },
});
