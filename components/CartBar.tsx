import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Animated, Platform } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors, Radius, Spacing } from '../lib/theme';
import { useAppStore } from '../lib/store';

export default function CartBar() {
  const cart = useAppStore((s) => s.cart);
  const getCartCount = useAppStore((s) => s.getCartCount);
  const getGrandTotal = useAppStore((s) => s.getGrandTotal);
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const slideAnim = React.useRef(new Animated.Value(100)).current;

  const count = getCartCount();
  const total = getGrandTotal();

  // Tab bar height: 56px + bottom inset (same formula as _layout.tsx)
  const tabBarHeight = 56 + (Platform.OS === 'android' ? Math.max(insets.bottom, 8) : insets.bottom);
  // Float 12px above the tab bar
  const bottomOffset = tabBarHeight + 12;

  React.useEffect(() => {
    if (count > 0) {
      Animated.spring(slideAnim, {
        toValue: 0,
        useNativeDriver: true,
        tension: 50,
        friction: 8,
      }).start();
    } else {
      Animated.timing(slideAnim, {
        toValue: 100,
        duration: 200,
        useNativeDriver: true,
      }).start();
    }
  }, [count]);

  if (count === 0) return null;

  return (
    <Animated.View
      style={[
        styles.container,
        { bottom: bottomOffset, transform: [{ translateY: slideAnim }] },
      ]}
    >
      <TouchableOpacity
        style={styles.bar}
        onPress={() => router.push('/cart')}
        activeOpacity={0.9}
      >
        <View style={styles.left}>
          <View style={styles.countBadge}>
            <Text style={styles.countText}>{count}</Text>
          </View>
          <Text style={styles.label}>
            {count === 1 ? '1 item' : `${count} items`} added
          </Text>
        </View>
        <View style={styles.right}>
          <Text style={styles.total}>₹{total.toFixed(0)}</Text>
          <Text style={styles.viewCart}>View Cart →</Text>
        </View>
      </TouchableOpacity>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    left: Spacing.xl,
    right: Spacing.xl,
    zIndex: 100,
  },
  bar: {
    backgroundColor: Colors.primaryDark,
    borderRadius: Radius.xl,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    shadowColor: Colors.primary,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.35,
    shadowRadius: 16,
    elevation: 10,
  },
  left: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  countBadge: {
    backgroundColor: Colors.primary,
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 8,
  },
  countText: {
    color: Colors.white,
    fontSize: 13,
    fontWeight: '800',
  },
  label: {
    color: Colors.white,
    fontSize: 14,
    fontWeight: '500',
  },
  right: {
    alignItems: 'flex-end',
  },
  total: {
    color: Colors.white,
    fontSize: 18,
    fontWeight: '800',
  },
  viewCart: {
    color: Colors.primaryLight,
    fontSize: 11,
    fontWeight: '600',
  },
});
