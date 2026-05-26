import React, { useEffect, useRef } from 'react';
import { View, Text, StyleSheet, Animated } from 'react-native';
import { Colors, Radius, Spacing } from '../lib/theme';

interface OrderStatusTrackerProps {
  status: 'received' | 'preparing' | 'packed' | 'out_for_delivery' | 'delivered' | 'cancelled';
}

const STEPS = [
  { key: 'received', label: 'Order Received', icon: '📋', color: Colors.statusReceived },
  { key: 'preparing', label: 'Preparing', icon: '👨‍🍳', color: Colors.statusPreparing },
  { key: 'packed', label: 'Packed & Ready', icon: '📦', color: '#9C27B0' },
  { key: 'out_for_delivery', label: 'Out for Delivery', icon: '🛵', color: Colors.statusOutForDelivery },
  { key: 'delivered', label: 'Delivered', icon: '✅', color: Colors.statusDelivered },
];

export default function OrderStatusTracker({ status }: OrderStatusTrackerProps) {
  const pulseAnim = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: 1.15,
          duration: 1000,
          useNativeDriver: true,
        }),
        Animated.timing(pulseAnim, {
          toValue: 1,
          duration: 1000,
          useNativeDriver: true,
        }),
      ])
    ).start();
  }, []);

  if (status === 'cancelled') {
    return (
      <View style={styles.cancelledContainer}>
        <Text style={styles.cancelledIcon}>❌</Text>
        <Text style={styles.cancelledText}>Order Cancelled</Text>
      </View>
    );
  }

  const currentIndex = STEPS.findIndex((s) => s.key === status);

  return (
    <View style={styles.container}>
      {STEPS.map((step, index) => {
        const isActive = index <= currentIndex;
        const isCurrent = index === currentIndex;
        const isLast = index === STEPS.length - 1;

        return (
          <View key={step.key} style={styles.stepRow}>
            <View style={styles.stepLeft}>
              <Animated.View
                style={[
                  styles.dot,
                  isActive && { backgroundColor: step.color },
                  isCurrent && styles.dotCurrent,
                  isCurrent && { transform: [{ scale: pulseAnim }] },
                ]}
              >
                <Text style={styles.stepIcon}>{step.icon}</Text>
              </Animated.View>
              {!isLast && (
                <View
                  style={[
                    styles.line,
                    isActive && index < currentIndex && { backgroundColor: STEPS[index + 1].color },
                  ]}
                />
              )}
            </View>
            <View style={styles.stepContent}>
              <Text
                style={[
                  styles.stepLabel,
                  isActive && { color: Colors.onBackground, fontWeight: '600' },
                  isCurrent && { fontWeight: '700', fontSize: 16 },
                ]}
              >
                {step.label}
              </Text>
              {isCurrent && (
                <Text style={styles.stepStatus}>In Progress...</Text>
              )}
              {isActive && !isCurrent && (
                <Text style={styles.stepDone}>Completed</Text>
              )}
            </View>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingVertical: Spacing.lg,
  },
  stepRow: {
    flexDirection: 'row',
    minHeight: 64,
  },
  stepLeft: {
    alignItems: 'center',
    width: 48,
  },
  dot: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Colors.surfaceContainerHigh,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dotCurrent: {
    width: 46,
    height: 46,
    borderRadius: 23,
    shadowColor: Colors.primary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 10,
    elevation: 6,
  },
  stepIcon: {
    fontSize: 18,
  },
  line: {
    width: 3,
    flex: 1,
    backgroundColor: Colors.outlineVariant,
    borderRadius: 2,
    marginVertical: 4,
  },
  stepContent: {
    flex: 1,
    marginLeft: Spacing.md,
    justifyContent: 'center',
    paddingBottom: Spacing.md,
  },
  stepLabel: {
    fontSize: 14,
    color: Colors.outline,
    fontWeight: '400',
  },
  stepStatus: {
    fontSize: 12,
    color: Colors.primary,
    fontWeight: '600',
    marginTop: 2,
  },
  stepDone: {
    fontSize: 11,
    color: Colors.success,
    fontWeight: '500',
    marginTop: 1,
  },
  cancelledContainer: {
    alignItems: 'center',
    padding: Spacing.xxl,
  },
  cancelledIcon: {
    fontSize: 48,
    marginBottom: Spacing.md,
  },
  cancelledText: {
    fontSize: 18,
    fontWeight: '700',
    color: Colors.error,
  },
});
