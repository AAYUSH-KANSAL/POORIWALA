import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  Alert,
  Modal,
  TextInput,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Colors, Radius, Spacing } from '../../lib/theme';
import { useAppStore } from '../../lib/store';
import { supabase } from '../../lib/supabase';
import { handleLogout as authSessionLogout } from '../../lib/auth-session';

export default function ProfileScreen() {
  const session = useAppStore((s) => s.session);
  const profile = useAppStore((s) => s.profile);
  const setProfile = useAppStore((s) => s.setProfile);
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const bottomPad = Platform.OS === 'android' ? Math.max(insets.bottom, 8) : insets.bottom;

  // Edit states
  const [modalVisible, setModalVisible] = useState(false);
  const [editField, setEditField] = useState<'full_name' | 'phone' | 'address' | null>(null);
  const [editValue, setEditValue] = useState('');
  const [saving, setSaving] = useState(false);

  // Structured Address States
  const [houseNumber, setHouseNumber] = useState('');
  const [apartmentRoad, setApartmentRoad] = useState('');
  const [landmark, setLandmark] = useState('');
  const [addressType, setAddressType] = useState<'Home' | 'Work' | 'Other'>('Home');

  // Password change states
  const [passwordModalVisible, setPasswordModalVisible] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [updatingPassword, setUpdatingPassword] = useState(false);

  // Advanced Profile Features (Avatar Picker & Milestone Stats)
  const [avatarModalVisible, setAvatarModalVisible] = useState(false);
  const [updatingAvatar, setUpdatingAvatar] = useState(false);
  const [totalOrders, setTotalOrders] = useState(0);

  const avatarOptions = ['🍛', '🍲', '🧑‍🍳', '🌶️', '🥑', '🦁', '🐼', '🦊', '🍕', '🍩', '🥞', '🧑'];

  useEffect(() => {
    if (!session?.user?.id) return;
    
    const fetchStats = async () => {
      try {
        const { count, error } = await supabase
          .from('orders')
          .select('*', { count: 'exact', head: true })
          .eq('user_id', session.user.id);
        
        if (!error && count !== null) {
          setTotalOrders(count);
        }
      } catch (err) {
        console.error('Error fetching order count stats:', err);
      }
    };
    
    fetchStats();
  }, [session?.user?.id]);

  const getMemberSince = () => {
    if (!profile?.created_at) return '';
    const date = new Date(profile.created_at);
    return date.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
  };

  const handleSaveAvatar = async (selectedEmoji: string) => {
    if (!session?.user?.id) return;
    setUpdatingAvatar(true);
    try {
      const { error } = await supabase
        .from('profiles')
        .update({ avatar_url: selectedEmoji })
        .eq('id', session.user.id);

      if (error) throw error;

      // Update Zustand state
      if (profile) {
        setProfile({
          ...profile,
          avatar_url: selectedEmoji,
        });
      }

      setAvatarModalVisible(false);
    } catch (err: any) {
      Alert.alert('Error', err.message || 'Failed to save avatar choice.');
    } finally {
      setUpdatingAvatar(false);
    }
  };

  const closePasswordModal = () => {
    setPasswordModalVisible(false);
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
  };

  const handleUpdatePassword = async () => {
    if (!session || !session.user || !session.user.email) {
      Alert.alert('Error', 'No active session found.');
      return;
    }
    if (!currentPassword.trim()) {
      Alert.alert('Validation Error', 'Current password is required.');
      return;
    }
    if (!newPassword.trim()) {
      Alert.alert('Validation Error', 'New password cannot be empty.');
      return;
    }
    
    // Advanced Security Validations
    const hasUpperCase = /[A-Z]/.test(newPassword);
    const hasLowerCase = /[a-z]/.test(newPassword);
    const hasNumber = /[0-9]/.test(newPassword);
    const hasSpecialChar = /[!@#$%^&*(),.?":{}|<>]/.test(newPassword);

    if (newPassword.length < 8) {
      Alert.alert('Validation Error', 'New password must be at least 8 characters long.');
      return;
    }
    if (!hasUpperCase) {
      Alert.alert('Validation Error', 'New password must contain at least one uppercase letter (A-Z).');
      return;
    }
    if (!hasLowerCase) {
      Alert.alert('Validation Error', 'New password must contain at least one lowercase letter (a-z).');
      return;
    }
    if (!hasNumber) {
      Alert.alert('Validation Error', 'New password must contain at least one number (0-9).');
      return;
    }
    if (!hasSpecialChar) {
      Alert.alert('Validation Error', 'New password must contain at least one special character (e.g. ! @ # $ % & *).');
      return;
    }
    
    if (newPassword === currentPassword) {
      Alert.alert('Validation Error', 'New password must be different from current password.');
      return;
    }
    if (newPassword !== confirmPassword) {
      Alert.alert('Validation Error', 'New passwords do not match.');
      return;
    }

    setUpdatingPassword(true);
    try {
      // 1. Verify the current password by trying to log in
      const { error: verifyError } = await supabase.auth.signInWithPassword({
        email: session.user.email,
        password: currentPassword.trim(),
      });

      if (verifyError) {
        throw new Error('Incorrect current password. Please try again.');
      }

      // 2. If verification succeeded, update the password
      const { error: updateError } = await supabase.auth.updateUser({
        password: newPassword.trim(),
      });

      if (updateError) throw updateError;

      Alert.alert('Success', 'Password updated successfully!');
      setPasswordModalVisible(false);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (error: any) {
      Alert.alert('Error', error.message || 'Failed to update password');
    } finally {
      setUpdatingPassword(false);
    }
  };

  const handleLogout = async () => {
    Alert.alert('Logout', 'Are you sure you want to logout from PooriWala?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Logout',
        style: 'destructive',
        onPress: async () => {
          await authSessionLogout();
        },
      },
    ]);
  };

  const openEditModal = (field: 'full_name' | 'phone' | 'address') => {
    setEditField(field);
    const currentVal = profile?.[field] || '';
    setEditValue(currentVal);
    
    if (field === 'address') {
      if (currentVal.includes(':')) {
        // Structured format example: "🏠 Home: Flat 104, Block C, Royal Residency. Landmark: Near Golden Temple"
        const parts = currentVal.split(':');
        const typePart = parts[0].trim();
        const mainPart = parts.slice(1).join(':').trim();

        // Detect type
        if (typePart.includes('Home')) setAddressType('Home');
        else if (typePart.includes('Work')) setAddressType('Work');
        else setAddressType('Other');

        // Split main part and landmark
        if (mainPart.includes('Landmark:')) {
          const mainSubparts = mainPart.split('Landmark:');
          const fullAddressText = mainSubparts[0].trim();
          const landmarkText = mainSubparts[1].trim();
          
          // Split house and road by first comma
          const commaIdx = fullAddressText.indexOf(',');
          if (commaIdx !== -1) {
            setHouseNumber(fullAddressText.substring(0, commaIdx).trim());
            // Remove trailing comma from road name if exists
            let roadPart = fullAddressText.substring(commaIdx + 1).trim();
            if (roadPart.endsWith(',')) roadPart = roadPart.slice(0, -1).trim();
            setApartmentRoad(roadPart);
          } else {
            setHouseNumber('');
            setApartmentRoad(fullAddressText);
          }
          setLandmark(landmarkText);
        } else {
          // No landmark
          const commaIdx = mainPart.indexOf(',');
          if (commaIdx !== -1) {
            setHouseNumber(mainPart.substring(0, commaIdx).trim());
            let roadPart = mainPart.substring(commaIdx + 1).trim();
            if (roadPart.endsWith(',')) roadPart = roadPart.slice(0, -1).trim();
            setApartmentRoad(roadPart);
          } else {
            setHouseNumber('');
            setApartmentRoad(mainPart);
          }
          setLandmark('');
        }
      } else {
        // Fallback for simple address
        setHouseNumber('');
        setApartmentRoad(currentVal);
        setLandmark('');
        setAddressType('Home');
      }
    }
    
    setModalVisible(true);
  };

  const handleSave = async () => {
    if (!session || !editField) return;
    
    let finalValue = editValue.trim();
    if (editField === 'full_name' && !finalValue) {
      Alert.alert('Validation Error', 'Full Name is required');
      return;
    }

    if (editField === 'address') {
      if (!houseNumber.trim()) {
        Alert.alert('Validation Error', 'House / Flat / Block No. is required');
        return;
      }
      if (!apartmentRoad.trim()) {
        Alert.alert('Validation Error', 'Apartment / Road / Area is required');
        return;
      }
      const emoji = addressType === 'Home' ? '🏠' : addressType === 'Work' ? '💼' : '📍';
      finalValue = `${emoji} ${addressType}: ${houseNumber.trim()}, ${apartmentRoad.trim()}`;
      if (landmark.trim()) {
        finalValue += `. Landmark: ${landmark.trim()}`;
      }
    }

    setSaving(true);
    try {
      const { error } = await supabase
        .from('profiles')
        .update({ [editField]: finalValue || null })
        .eq('id', session.user.id);

      if (error) throw error;

      // Update orders table with new info so active/existing orders match updated profile
      let ordersUpdate: any = {};
      if (editField === 'full_name') {
        ordersUpdate.customer_name = finalValue;
      } else if (editField === 'phone') {
        ordersUpdate.customer_phone = finalValue;
      } else if (editField === 'address') {
        ordersUpdate.delivery_address = finalValue;
      }

      if (Object.keys(ordersUpdate).length > 0) {
        await supabase
          .from('orders')
          .update(ordersUpdate)
          .eq('user_id', session.user.id);
      }

      // Update Zustand state
      if (profile) {
        setProfile({
          ...profile,
          [editField]: finalValue || null,
        });
      }

      setModalVisible(false);
    } catch (error: any) {
      Alert.alert('Error', error.message || 'Failed to update profile');
    } finally {
      setSaving(false);
    }
  };

  const getFieldLabel = () => {
    switch (editField) {
      case 'full_name': return 'Full Name';
      case 'phone': return 'Phone Number';
      case 'address': return 'Delivery Address';
      default: return '';
    }
  };

  const menuOptions = [
    { icon: '📋', title: 'My Orders', subtitle: 'View order history', action: () => router.push('/orders' as any) },
    { icon: '👤', title: 'Edit Name', subtitle: profile?.full_name || 'Add your name', action: () => openEditModal('full_name') },
    { icon: '📍', title: 'Delivery Address', subtitle: profile?.address || 'Add your address', action: () => openEditModal('address') },
    { icon: '📞', title: 'Phone Number', subtitle: profile?.phone || 'Add phone number', action: () => openEditModal('phone') },
    { icon: '🔒', title: 'Change Password', subtitle: 'Update account password', action: () => setPasswordModalVisible(true) },
    ...(profile?.role === 'admin'
      ? [{ icon: '⚙️', title: 'Admin Panel', subtitle: 'Manage orders & menu', action: () => router.push('/admin') }]
      : []),
    { icon: '🌱', title: 'About PooriWala', subtitle: 'Pure Veg Delicacies • Made with ❤️', action: () => {} },
  ];

  // Dynamic Password Validations
  const isLengthValid = newPassword.length >= 8;
  const isUpperValid = /[A-Z]/.test(newPassword);
  const isLowerValid = /[a-z]/.test(newPassword);
  const isNumberValid = /[0-9]/.test(newPassword);
  const isSpecialValid = /[!@#$%^&*(),.?":{}|<>]/.test(newPassword);

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
        
        {/* Profile Header */}
        <View style={styles.profileHeader}>
          <TouchableOpacity
            style={styles.avatarGlowContainer}
            activeOpacity={0.85}
            onPress={() => setAvatarModalVisible(true)}
          >
            <View style={styles.avatar}>
              {profile?.avatar_url && profile.avatar_url.trim().length > 0 ? (
                <Text style={[styles.avatarText, { fontSize: 44 }]}>
                  {profile.avatar_url}
                </Text>
              ) : (
                <Text style={styles.avatarText}>
                  {(profile?.full_name || 'U').charAt(0).toUpperCase()}
                </Text>
              )}
              {/* Subtle edit overlay badge */}
              <View style={styles.avatarEditBadge}>
                <Text style={styles.avatarEditBadgeText}>✏️</Text>
              </View>
            </View>
          </TouchableOpacity>
          
          <Text style={styles.userName}>{profile?.full_name || 'Guest User'}</Text>
          <Text style={styles.userPhone}>{profile?.phone || session?.user?.phone || 'Add phone number'}</Text>
          
          {/* Milestone Profile Stats */}
          <View style={styles.statsContainer}>
            <View style={styles.statBox}>
              <Text style={styles.statValue}>🍛 {totalOrders}</Text>
              <Text style={styles.statLabel}>Orders Placed</Text>
            </View>
            <View style={styles.statDivider} />
            <View style={styles.statBox}>
              <Text style={styles.statValue}>📅 {getMemberSince() || 'Today'}</Text>
              <Text style={styles.statLabel}>Member Since</Text>
            </View>
          </View>
          
          {profile?.role === 'admin' && (
            <View style={styles.adminBadge}>
              <Text style={styles.adminText}>⚙️ Store Manager</Text>
            </View>
          )}
        </View>

        {/* Menu Options Section */}
        <View style={styles.menuSection}>
          {menuOptions.map((option, index) => (
            <TouchableOpacity
              key={index}
              style={[
                styles.menuItem,
                index === menuOptions.length - 1 && { borderBottomWidth: 0 }
              ]}
              onPress={option.action}
              activeOpacity={0.7}
            >
              <View style={styles.menuIconBox}>
                <Text style={styles.menuIcon}>{option.icon}</Text>
              </View>
              <View style={styles.menuContent}>
                <Text style={styles.menuTitle}>{option.title}</Text>
                <Text style={styles.menuSubtitle} numberOfLines={1}>{option.subtitle}</Text>
              </View>
              <Text style={styles.menuArrow}>›</Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* Logout Button */}
        <TouchableOpacity style={styles.logoutBtn} onPress={handleLogout} activeOpacity={0.85}>
          <Text style={styles.logoutText}>🚪 Logout Account</Text>
        </TouchableOpacity>

        <View style={{ height: 100 + bottomPad }} />
      </ScrollView>

      {/* Edit Field Sheet Modal */}
      <Modal
        visible={modalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setModalVisible(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalOverlay}
        >
          <TouchableOpacity
            style={styles.modalBackground}
            activeOpacity={1}
            onPress={() => setModalVisible(false)}
          />
          <View style={styles.modalSheet}>
            <View style={styles.modalDragHandle} />
            <Text style={styles.modalTitle}>Update {getFieldLabel()}</Text>
            
            {editField === 'address' ? (
              <View style={{ width: '100%', gap: Spacing.sm }}>
                {/* Address Type Selector */}
                <Text style={styles.inputLabel}>Save Address As</Text>
                <View style={styles.typeSelectorRow}>
                  {(['Home', 'Work', 'Other'] as const).map((type) => {
                    const isSelected = addressType === type;
                    const emoji = type === 'Home' ? '🏠' : type === 'Work' ? '💼' : '📍';
                    return (
                      <TouchableOpacity
                        key={type}
                        style={[
                          styles.typeSelectorBtn,
                          isSelected && styles.typeSelectorBtnActive,
                        ]}
                        onPress={() => setAddressType(type)}
                      >
                        <Text style={[styles.typeText, isSelected && styles.typeTextActive]}>
                          {emoji} {type}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                {/* House/Flat Input */}
                <Text style={styles.inputLabel}>House / Flat / Block No.</Text>
                <View style={styles.inputContainer}>
                  <TextInput
                    style={styles.input}
                    value={houseNumber}
                    onChangeText={setHouseNumber}
                    placeholder="e.g. Flat 104, Block C"
                    placeholderTextColor="#A0A0A0"
                    autoFocus
                  />
                </View>

                {/* Apartment/Area Input */}
                <Text style={styles.inputLabel}>Apartment / Road / Area</Text>
                <View style={[styles.inputContainer, { height: 75 }]}>
                  <TextInput
                    style={[styles.input, { height: 65, textAlignVertical: 'top' }]}
                    value={apartmentRoad}
                    onChangeText={setApartmentRoad}
                    placeholder="e.g. Royal Residency, Sector 62"
                    placeholderTextColor="#A0A0A0"
                    multiline
                  />
                </View>

                {/* Landmark Input */}
                <Text style={styles.inputLabel}>Landmark (Optional)</Text>
                <View style={[styles.inputContainer, { marginBottom: Spacing.lg }]}>
                  <TextInput
                    style={styles.input}
                    value={landmark}
                    onChangeText={setLandmark}
                    placeholder="e.g. Near Golden Temple"
                    placeholderTextColor="#A0A0A0"
                  />
                </View>
              </View>
            ) : (
              <View style={styles.inputContainer}>
                <TextInput
                  style={styles.input}
                  value={editValue}
                  onChangeText={setEditValue}
                  placeholder={`Enter your ${getFieldLabel().toLowerCase()}...`}
                  placeholderTextColor="#A0A0A0"
                  keyboardType={editField === 'phone' ? 'phone-pad' : 'default'}
                  autoFocus
                />
              </View>
            )}

            <View style={styles.modalActions}>
              <TouchableOpacity
                style={styles.cancelBtn}
                onPress={() => setModalVisible(false)}
                disabled={saving}
              >
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.saveBtn}
                onPress={handleSave}
                disabled={saving}
              >
                {saving ? (
                  <ActivityIndicator color={Colors.white} size="small" />
                ) : (
                  <Text style={styles.saveBtnText}>Save</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Change Password Modal */}
      <Modal
        visible={passwordModalVisible}
        transparent
        animationType="slide"
        onRequestClose={closePasswordModal}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalOverlay}
        >
          <TouchableOpacity
            style={styles.modalBackground}
            activeOpacity={1}
            onPress={closePasswordModal}
          />
          <View style={styles.modalSheet}>
            <View style={styles.modalDragHandle} />
            <Text style={styles.modalTitle}>🔒 Change Password</Text>
            
            <View style={[styles.inputContainer, { marginBottom: Spacing.sm }]}>
              <TextInput
                style={styles.input}
                value={currentPassword}
                onChangeText={setCurrentPassword}
                placeholder="Enter current password"
                placeholderTextColor="#A0A0A0"
                secureTextEntry
                autoFocus
              />
            </View>

            <View style={[styles.inputContainer, { marginBottom: Spacing.sm }]}>
              <TextInput
                style={styles.input}
                value={newPassword}
                onChangeText={setNewPassword}
                placeholder="Enter new password"
                placeholderTextColor="#A0A0A0"
                secureTextEntry
              />
            </View>

            {newPassword.length > 0 && (
              <View style={styles.reqCard}>
                <Text style={styles.reqHeader}>Password must contain:</Text>
                
                <View style={styles.reqRow}>
                  <Text style={[styles.reqCheck, isLengthValid ? styles.reqCheckOk : styles.reqCheckNo]}>
                    {isLengthValid ? '✓' : '•'}
                  </Text>
                  <Text style={[styles.reqText, isLengthValid ? styles.reqTextOk : styles.reqTextNo]}>
                    At least 8 characters long
                  </Text>
                </View>

                <View style={styles.reqRow}>
                  <Text style={[styles.reqCheck, isUpperValid ? styles.reqCheckOk : styles.reqCheckNo]}>
                    {isUpperValid ? '✓' : '•'}
                  </Text>
                  <Text style={[styles.reqText, isUpperValid ? styles.reqTextOk : styles.reqTextNo]}>
                    At least one uppercase letter (A-Z)
                  </Text>
                </View>

                <View style={styles.reqRow}>
                  <Text style={[styles.reqCheck, isLowerValid ? styles.reqCheckOk : styles.reqCheckNo]}>
                    {isLowerValid ? '✓' : '•'}
                  </Text>
                  <Text style={[styles.reqText, isLowerValid ? styles.reqTextOk : styles.reqTextNo]}>
                    At least one lowercase letter (a-z)
                  </Text>
                </View>

                <View style={styles.reqRow}>
                  <Text style={[styles.reqCheck, isNumberValid ? styles.reqCheckOk : styles.reqCheckNo]}>
                    {isNumberValid ? '✓' : '•'}
                  </Text>
                  <Text style={[styles.reqText, isNumberValid ? styles.reqTextOk : styles.reqTextNo]}>
                    At least one number (0-9)
                  </Text>
                </View>

                <View style={styles.reqRow}>
                  <Text style={[styles.reqCheck, isSpecialValid ? styles.reqCheckOk : styles.reqCheckNo]}>
                    {isSpecialValid ? '✓' : '•'}
                  </Text>
                  <Text style={[styles.reqText, isSpecialValid ? styles.reqTextOk : styles.reqTextNo]}>
                    At least one special character (e.g. ! @ # $)
                  </Text>
                </View>
              </View>
            )}

            <View style={styles.inputContainer}>
              <TextInput
                style={styles.input}
                value={confirmPassword}
                onChangeText={setConfirmPassword}
                placeholder="Confirm new password"
                placeholderTextColor="#A0A0A0"
                secureTextEntry
              />
            </View>

            <View style={styles.modalActions}>
              <TouchableOpacity
                style={styles.cancelBtn}
                onPress={closePasswordModal}
                disabled={updatingPassword}
              >
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.saveBtn}
                onPress={handleUpdatePassword}
                disabled={updatingPassword}
              >
                {updatingPassword ? (
                  <ActivityIndicator color={Colors.white} size="small" />
                ) : (
                  <Text style={styles.saveBtnText}>Update</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Avatar Emoji Picker Modal */}
      <Modal
        visible={avatarModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setAvatarModalVisible(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalOverlay}
        >
          <TouchableOpacity
            style={styles.modalBackground}
            activeOpacity={1}
            onPress={() => setAvatarModalVisible(false)}
          />
          <View style={styles.modalSheet}>
            <View style={styles.modalDragHandle} />
            <Text style={styles.modalTitle}>🍛 Choose Profile Avatar</Text>
            <Text style={styles.modalSubtitleLabel}>Select a premium food or character icon to represent you:</Text>
            
            {updatingAvatar ? (
              <View style={{ height: 180, alignItems: 'center', justifyContent: 'center' }}>
                <ActivityIndicator size="large" color={Colors.primary} />
                <Text style={{ marginTop: Spacing.sm, color: Colors.outline, fontWeight: '500' }}>
                  Updating your avatar...
                </Text>
              </View>
            ) : (
              <View style={styles.avatarGrid}>
                {avatarOptions.map((emoji, index) => {
                  const isSelected = profile?.avatar_url === emoji;
                  return (
                    <TouchableOpacity
                      key={index}
                      style={[
                        styles.avatarGridItem,
                        isSelected && styles.avatarGridItemActive
                      ]}
                      onPress={() => handleSaveAvatar(emoji)}
                      activeOpacity={0.7}
                    >
                      <Text style={styles.avatarGridEmoji}>{emoji}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            )}

            <View style={[styles.modalActions, { marginTop: Spacing.xl }]}>
              <TouchableOpacity
                style={styles.cancelBtn}
                onPress={() => setAvatarModalVisible(false)}
                disabled={updatingAvatar}
              >
                <Text style={styles.cancelBtnText}>Close</Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8F9FA',
  },
  scrollContent: {
    paddingBottom: 40,
  },
  profileHeader: {
    alignItems: 'center',
    paddingVertical: Spacing.xxl,
    paddingHorizontal: Spacing.xl,
    backgroundColor: '#FFFFFF',
    borderBottomLeftRadius: Radius.xl,
    borderBottomRightRadius: Radius.xl,
    shadowColor: 'rgba(0,0,0,0.04)',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 1,
    shadowRadius: 20,
    elevation: 3,
    marginBottom: Spacing.xl,
  },
  avatarGlowContainer: {
    padding: 6,
    borderRadius: Radius.full,
    backgroundColor: 'rgba(255, 107, 53, 0.08)',
    marginBottom: Spacing.md,
  },
  avatar: {
    width: 86,
    height: 86,
    borderRadius: 43,
    backgroundColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: Colors.primary,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.35,
    shadowRadius: 15,
    elevation: 8,
  },
  avatarText: {
    fontSize: 36,
    fontWeight: '800',
    color: Colors.white,
  },
  userName: {
    fontSize: 22,
    fontWeight: '800',
    color: Colors.onBackground,
    letterSpacing: -0.5,
  },
  userPhone: {
    fontSize: 14,
    color: Colors.outline,
    marginTop: 4,
    fontWeight: '500',
  },
  adminBadge: {
    backgroundColor: '#FFF3E0',
    paddingHorizontal: 14,
    paddingVertical: 5,
    borderRadius: Radius.full,
    marginTop: 10,
    borderWidth: 1,
    borderColor: '#FFE0B2',
  },
  adminText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#E65100',
    letterSpacing: 0.5,
  },
  menuSection: {
    marginHorizontal: Spacing.xl,
    backgroundColor: '#FFFFFF',
    borderRadius: Radius.xl,
    overflow: 'hidden',
    shadowColor: 'rgba(0, 0, 0, 0.03)',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 1,
    shadowRadius: 24,
    elevation: 2,
    borderWidth: 1,
    borderColor: 'rgba(255, 107, 53, 0.04)',
  },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.lg,
    paddingVertical: 18,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F3F5',
  },
  menuIconBox: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: '#FFF5F2',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: Spacing.md,
  },
  menuIcon: {
    fontSize: 20,
  },
  menuContent: {
    flex: 1,
  },
  menuTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: Colors.onBackground,
  },
  menuSubtitle: {
    fontSize: 12,
    color: Colors.outline,
    marginTop: 2,
    fontWeight: '400',
  },
  menuArrow: {
    fontSize: 22,
    color: '#CED4DA',
    fontWeight: '300',
  },
  logoutBtn: {
    marginHorizontal: Spacing.xl,
    marginTop: Spacing.xxl,
    backgroundColor: '#FFF5F5',
    borderRadius: Radius.xl,
    paddingVertical: 16,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#FFE3E3',
  },
  logoutText: {
    fontSize: 15,
    fontWeight: '700',
    color: Colors.error,
  },

  // Modal styling
  modalOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  modalBackground: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
  },
  modalSheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: Radius.xl,
    borderTopRightRadius: Radius.xl,
    padding: Spacing.xl,
    paddingBottom: Platform.OS === 'ios' ? 40 : 25,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: -10 },
    shadowOpacity: 0.15,
    shadowRadius: 20,
    elevation: 24,
  },
  modalDragHandle: {
    width: 40,
    height: 5,
    borderRadius: Radius.full,
    backgroundColor: '#E9ECEF',
    alignSelf: 'center',
    marginBottom: Spacing.lg,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: Colors.onBackground,
    marginBottom: Spacing.lg,
    textAlign: 'left',
  },
  inputContainer: {
    backgroundColor: '#F8F9FA',
    borderRadius: Radius.lg,
    paddingHorizontal: Spacing.md,
    borderWidth: 1,
    borderColor: '#E9ECEF',
    marginBottom: Spacing.xl,
  },
  input: {
    fontSize: 15,
    color: Colors.onBackground,
    paddingVertical: 14,
  },
  inputMultiline: {
    minHeight: 100,
    textAlignVertical: 'top',
  },
  modalActions: {
    flexDirection: 'row',
    gap: 12,
  },
  cancelBtn: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: Radius.lg,
    backgroundColor: '#F1F3F5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelBtnText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#495057',
  },
  saveBtn: {
    flex: 2,
    paddingVertical: 14,
    borderRadius: Radius.lg,
    backgroundColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveBtnText: {
    fontSize: 15,
    fontWeight: '700',
    color: Colors.white,
  },
  inputLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: '#6C757D',
    marginBottom: 6,
    letterSpacing: 0.3,
  },
  typeSelectorRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: Spacing.md,
  },
  typeSelectorBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: Radius.md,
    backgroundColor: '#F8F9FA',
    borderWidth: 1,
    borderColor: '#E9ECEF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  typeSelectorBtnActive: {
    backgroundColor: '#FFF5F2',
    borderColor: '#FF6B35',
  },
  typeText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#495057',
  },
  typeTextActive: {
    color: '#FF6B35',
    fontWeight: '700',
  },
  reqCard: {
    backgroundColor: '#FFF9F6',
    borderRadius: Radius.md,
    padding: Spacing.md,
    marginBottom: Spacing.md,
    borderWidth: 1,
    borderColor: '#FFEBE5',
  },
  reqHeader: {
    fontSize: 11,
    fontWeight: '800',
    color: '#FF6B35',
    marginBottom: 6,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  reqRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: 2,
    gap: 6,
  },
  reqCheck: {
    fontSize: 13,
    fontWeight: '800',
    width: 16,
    textAlign: 'center',
  },
  reqCheckOk: {
    color: '#2B8A3E',
  },
  reqCheckNo: {
    color: '#A0A0A0',
  },
  reqText: {
    fontSize: 12,
    fontWeight: '500',
  },
  reqTextOk: {
    color: '#2B8A3E',
    fontWeight: '600',
  },
  reqTextNo: {
    color: '#868E96',
  },
  avatarEditBadge: {
    position: 'absolute',
    bottom: -2,
    right: -2,
    backgroundColor: '#FF6B35',
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 2,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 3,
    elevation: 4,
  },
  avatarEditBadgeText: {
    fontSize: 12,
  },
  statsContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFF9F6',
    borderRadius: Radius.lg,
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.lg,
    marginTop: Spacing.lg,
    borderWidth: 1,
    borderColor: '#FFEBE5',
    width: '90%',
  },
  statBox: {
    flex: 1,
    alignItems: 'center',
  },
  statValue: {
    fontSize: 16,
    fontWeight: '800',
    color: '#FF6B35',
  },
  statLabel: {
    fontSize: 11,
    color: Colors.outline,
    marginTop: 2,
    fontWeight: '600',
  },
  statDivider: {
    width: 1,
    height: 32,
    backgroundColor: '#FFEBE5',
  },
  modalSubtitleLabel: {
    fontSize: 13,
    color: Colors.outline,
    marginBottom: Spacing.lg,
    fontWeight: '500',
  },
  avatarGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    justifyContent: 'center',
    paddingVertical: Spacing.sm,
  },
  avatarGridItem: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: '#F8F9FA',
    borderWidth: 2,
    borderColor: '#E9ECEF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarGridItemActive: {
    borderColor: '#FF6B35',
    backgroundColor: '#FFF5F2',
    shadowColor: '#FF6B35',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 6,
    elevation: 3,
  },
  avatarGridEmoji: {
    fontSize: 32,
  },
});
