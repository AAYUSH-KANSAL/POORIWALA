import React from 'react';
import {
  View,
  Text,
  Modal,
  StyleSheet,
  TouchableOpacity,
  Dimensions,
  Platform,
} from 'react-native';
import { Colors, Radius, Spacing } from '../lib/theme';
import { useAppStore } from '../lib/store';

const { width } = Dimensions.get('window');

export default function SessionConflictModal() {
  const visible = useAppStore((s) => s.sessionConflictVisible);
  const resolve = useAppStore((s) => s.sessionConflictResolve);

  if (!visible) return null;

  const handleChoice = (continueSession: boolean) => {
    if (resolve) {
      resolve(continueSession);
    }
  };

  return (
    <Modal
      transparent
      visible={visible}
      animationType="fade"
      statusBarTranslucent
    >
      <View style={styles.overlay}>
        <View style={styles.modalCard}>
          {/* Top Decorative Alert Bar */}
          <View style={styles.topAccentBar} />

          {/* Warning Icon Badge */}
          <View style={styles.iconContainer}>
            <Text style={styles.warningIcon}>📱</Text>
          </View>

          {/* Content */}
          <Text style={styles.title}>Account in Use</Text>
          
          <Text style={styles.message}>
            Your PooriWala account is currently logged in and active on another device.
          </Text>
          
          <Text style={styles.subMessage}>
            Would you like to sign out from the other device and continue on this one? Only one device can order at a time.
          </Text>

          {/* Actions */}
          <View style={styles.buttonContainer}>
            <TouchableOpacity
              style={styles.primaryButton}
              activeOpacity={0.8}
              onPress={() => handleChoice(true)}
            >
              <Text style={styles.primaryButtonText}>
                Sign Out Other Device & Continue
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.secondaryButton}
              activeOpacity={0.8}
              onPress={() => handleChoice(false)}
            >
              <Text style={styles.secondaryButtonText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: Spacing.lg,
  },
  modalCard: {
    width: Math.min(width - 40, 360),
    backgroundColor: '#FFFFFF',
    borderRadius: Radius.xl,
    padding: Spacing.xl,
    alignItems: 'center',
    overflow: 'hidden',
    ...Platform.select({
      ios: {
        shadowColor: '#000000',
        shadowOffset: { width: 0, height: 10 },
        shadowOpacity: 0.15,
        shadowRadius: 20,
      },
      android: {
        elevation: 10,
      },
    }),
  },
  topAccentBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 6,
    backgroundColor: Colors.primary || '#FF6F00',
  },
  iconContainer: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: '#FFF3E0',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: Spacing.md,
    marginTop: Spacing.xs,
  },
  warningIcon: {
    fontSize: 32,
  },
  title: {
    fontSize: 20,
    fontWeight: '800',
    color: '#212121',
    textAlign: 'center',
    marginBottom: Spacing.sm,
  },
  message: {
    fontSize: 14,
    fontWeight: '700',
    color: '#424242',
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: Spacing.xs,
  },
  subMessage: {
    fontSize: 12,
    fontWeight: '500',
    color: '#757575',
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: Spacing.lg,
  },
  buttonContainer: {
    width: '100%',
    gap: Spacing.sm,
  },
  primaryButton: {
    width: '100%',
    backgroundColor: Colors.primary || '#FF6F00',
    paddingVertical: 14,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryButtonText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
    textAlign: 'center',
  },
  secondaryButton: {
    width: '100%',
    borderWidth: 1,
    borderColor: '#E0E0E0',
    paddingVertical: 14,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FAFAFA',
  },
  secondaryButtonText: {
    color: '#616161',
    fontSize: 14,
    fontWeight: '700',
    textAlign: 'center',
  },
});
