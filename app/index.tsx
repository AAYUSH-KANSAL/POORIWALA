import React, { useEffect } from 'react';
import { View, ActivityIndicator, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import { useAppStore } from '../lib/store';
import { Colors } from '../lib/theme';

export default function RootIndex() {
  const session = useAppStore((s) => s.session);
  const profile = useAppStore((s) => s.profile);
  const authInitialized = useAppStore((s) => s.authInitialized);
  const router = useRouter();

  useEffect(() => {
    if (!authInitialized) return;

    if (!session) {
      router.replace('/welcome');
    } else {
      if (profile?.role === 'admin') {
        router.replace('/admin');
      } else {
        router.replace('/(tabs)');
      }
    }
  }, [authInitialized, session, profile]);

  return (
    <View style={styles.container}>
      <ActivityIndicator size="large" color={Colors.primary} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
