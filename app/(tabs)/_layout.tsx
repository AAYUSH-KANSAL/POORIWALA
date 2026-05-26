import React from 'react';
import { Tabs } from 'expo-router';
import { View, Text, StyleSheet, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors, Radius } from '../../lib/theme';
import { useAppStore } from '../../lib/store';

function TabIcon({ icon, focused }: { icon: string; focused: boolean }) {
  return (
    <View style={[styles.iconWrap, focused && styles.iconWrapActive]}>
      <Text style={[styles.icon, focused && styles.iconActive]}>{icon}</Text>
    </View>
  );
}

export default function TabLayout() {
  const cart = useAppStore((s) => s.cart);
  const cartCount = cart.reduce((count, item) => count + item.quantity, 0);
  const insets = useSafeAreaInsets();

  // On Android with software nav buttons the bottom inset is 0 but we need
  // extra padding; on gesture-nav devices the inset is already set. We add
  // a minimum floor so the bar is never flush with the physical edge.
  const extraBottom = Platform.OS === 'android' ? Math.max(insets.bottom, 8) : insets.bottom;
  const tabBarHeight = 56 + extraBottom;

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarStyle: [styles.tabBar, { height: tabBarHeight, paddingBottom: extraBottom }],
        tabBarActiveTintColor: Colors.primary,
        tabBarInactiveTintColor: Colors.outline,
        tabBarLabelStyle: styles.label,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Home',
          tabBarIcon: ({ focused }) => <TabIcon icon="🏠" focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="menu"
        options={{
          title: 'Menu',
          tabBarIcon: ({ focused }) => <TabIcon icon="🍽️" focused={focused} />,
          tabBarBadge: cartCount > 0 ? cartCount : undefined,
          tabBarBadgeStyle: styles.badgeStyle,
        }}
      />
      <Tabs.Screen
        name="orders"
        options={{
          title: 'Orders',
          tabBarIcon: ({ focused }) => <TabIcon icon="📋" focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: 'Profile',
          tabBarIcon: ({ focused }) => <TabIcon icon="👤" focused={focused} />,
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  tabBar: {
    backgroundColor: Colors.white,
    borderTopWidth: 0,
    shadowColor: Colors.primaryDark,
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.06,
    shadowRadius: 12,
    elevation: 12,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
  },
  iconWrap: {
    width: 44,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 16,
    marginTop: 4,
  },
  iconWrapActive: {
    backgroundColor: Colors.primaryContainer,
  },
  icon: { fontSize: 20 },
  iconActive: { fontSize: 22 },
  label: {
    fontSize: 10,
    fontWeight: '700',
    marginTop: 0,
    marginBottom: 4,
  },
  badgeStyle: {
    backgroundColor: Colors.primary,
    color: Colors.white,
    fontSize: 10,
    fontWeight: '800',
  },
});
