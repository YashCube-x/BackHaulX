import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { apiClient, BackHaulApiError } from '../api/client';
import { useDriver } from '../context/DriverContext';
import { Colors } from '../theme/colors';

export const LoginKycScreen: React.FC = () => {
  const {
    user,
    kycStatus,
    isMockMode,
    setMockMode,
    setAuthSession,
    setKycStatus,
    logout,
  } = useDriver();

  const [authMode, setAuthMode] = useState<'LOGIN' | 'REGISTER'>('LOGIN');
  const [name, setName] = useState('Rajesh Yadav');
  const [phone, setPhone] = useState('+91 9876543210');
  const [email, setEmail] = useState('rajesh.driver@backhaulx.in');
  const [phoneOrEmail, setPhoneOrEmail] = useState('+91 9876543210');
  const [password, setPassword] = useState('password123');
  const [authLoading, setAuthLoading] = useState(false);

  // KYC fields matching API_CONTRACTS.md: {license_no, vehicle_reg, capacity_kg, doc_url}
  const [licenseNo, setLicenseNo] = useState('UP80-20190045123');
  const [vehicleReg, setVehicleReg] = useState('UP-80-FT-4821');
  const [capacityKg, setCapacityKg] = useState('5000');
  const [docUrl, setDocUrl] = useState('https://cdn.backhaulx.in/kyc/dl-rc-701.pdf');
  const [kycLoading, setKycLoading] = useState(false);

  const handleAuth = async () => {
    setAuthLoading(true);
    try {
      if (authMode === 'LOGIN') {
        const res = await apiClient.login({
          phone_or_email: phoneOrEmail.trim(),
          password,
        });
        setAuthSession(res.user, res.access_token);
      } else {
        const res = await apiClient.register({
          name: name.trim(),
          phone: phone.trim(),
          email: email.trim(),
          password,
          role: 'DRIVER',
        });
        setAuthSession(
          {
            id: res.user_id,
            name: name.trim(),
            phone: phone.trim(),
            email: email.trim(),
            role: res.role,
            kyc_status: 'PENDING',
          },
          res.access_token
        );
      }
    } catch (err) {
      const msg =
        err instanceof BackHaulApiError
          ? `${err.error_code}: ${err.message}`
          : err instanceof Error
          ? err.message
          : 'Authentication failed';
      Alert.alert('Auth Error', msg);
    } finally {
      setAuthLoading(false);
    }
  };

  const handlePickKycDoc = async () => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.7,
      });
      if (!result.canceled && result.assets[0]?.uri) {
        setDocUrl(result.assets[0].uri);
      }
    } catch {
      setDocUrl('https://cdn.backhaulx.in/kyc/dl-rc-uploaded.jpg');
    }
  };

  const handleSubmitKyc = async () => {
    const cap = Number(capacityKg);
    if (!licenseNo.trim() || !vehicleReg.trim() || !cap || cap <= 0) {
      Alert.alert('Invalid KYC', 'Enter valid License No, Vehicle Reg, and Capacity.');
      return;
    }

    setKycLoading(true);
    try {
      const res = await apiClient.submitKyc({
        license_no: licenseNo.trim(),
        vehicle_reg: vehicleReg.trim().toUpperCase(),
        capacity_kg: cap,
        doc_url: docUrl.trim(),
      });
      setKycStatus(res.kyc_status);
      Alert.alert(
        'KYC Submitted',
        `Status is now ${res.kyc_status}. Ops Admin will verify your DL & RC.`
      );
    } catch (err) {
      const msg =
        err instanceof BackHaulApiError
          ? `${err.error_code}: ${err.message}`
          : err instanceof Error
          ? err.message
          : 'KYC submission failed';
      Alert.alert('KYC Error', msg);
    } finally {
      setKycLoading(false);
    }
  };

  const kycBadgeColor =
    kycStatus === 'VERIFIED'
      ? Colors.emerald
      : kycStatus === 'REJECTED'
      ? Colors.danger
      : Colors.primary;

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      {/* Mock / Live API Toggle */}
      <View style={styles.modeBanner}>
        <View style={{ flex: 1, marginRight: 12 }}>
          <Text style={styles.modeTitle}>
            Demo Mode: {isMockMode ? 'ON (Mock Fallback)' : 'OFF (Live FastAPI)'}
          </Text>
          <Text style={styles.modeSubtitle}>
            {isMockMode
              ? 'Simulated NH-19 responses — test all flows offline'
              : apiClient.getBaseUrl()}
          </Text>
        </View>
        <Switch
          value={isMockMode}
          onValueChange={setMockMode}
          trackColor={{ false: Colors.border, true: Colors.primary }}
          thumbColor={isMockMode ? Colors.ink : '#FFFFFF'}
        />
      </View>

      {/* Driver Auth Card */}
      {!user ? (
        <View style={styles.card}>
          <View style={styles.tabRow}>
            <TouchableOpacity
              style={[
                styles.tabBtn,
                authMode === 'LOGIN' && styles.tabBtnActive,
              ]}
              onPress={() => setAuthMode('LOGIN')}
            >
              <Text
                style={[
                  styles.tabText,
                  authMode === 'LOGIN' && styles.tabTextActive,
                ]}
              >
                Driver Login
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[
                styles.tabBtn,
                authMode === 'REGISTER' && styles.tabBtnActive,
              ]}
              onPress={() => setAuthMode('REGISTER')}
            >
              <Text
                style={[
                  styles.tabText,
                  authMode === 'REGISTER' && styles.tabTextActive,
                ]}
              >
                Register Partner
              </Text>
            </TouchableOpacity>
          </View>

          {authMode === 'LOGIN' ? (
            <>
              <Text style={styles.label}>PHONE OR EMAIL</Text>
              <TextInput
                style={styles.input}
                value={phoneOrEmail}
                onChangeText={setPhoneOrEmail}
                placeholder="+91 9876543210"
                placeholderTextColor={Colors.textMuted}
                autoCapitalize="none"
              />
            </>
          ) : (
            <>
              <Text style={styles.label}>FULL NAME</Text>
              <TextInput
                style={styles.input}
                value={name}
                onChangeText={setName}
                placeholder="Driver Name"
                placeholderTextColor={Colors.textMuted}
              />
              <Text style={styles.label}>PHONE</Text>
              <TextInput
                style={styles.input}
                value={phone}
                onChangeText={setPhone}
                placeholder="+91 9876543210"
                placeholderTextColor={Colors.textMuted}
              />
              <Text style={styles.label}>EMAIL</Text>
              <TextInput
                style={styles.input}
                value={email}
                onChangeText={setEmail}
                placeholder="driver@backhaulx.in"
                placeholderTextColor={Colors.textMuted}
                autoCapitalize="none"
              />
            </>
          )}

          <Text style={styles.label}>PASSWORD</Text>
          <TextInput
            style={styles.input}
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            placeholder="••••••••"
            placeholderTextColor={Colors.textMuted}
          />

          <TouchableOpacity
            style={styles.primaryBtn}
            onPress={handleAuth}
            disabled={authLoading}
          >
            {authLoading ? (
              <ActivityIndicator color={Colors.ink} />
            ) : (
              <Text style={styles.primaryBtnText}>
                {authMode === 'LOGIN' ? 'Sign In as Driver' : 'Create Driver Account'}
              </Text>
            )}
          </TouchableOpacity>
        </View>
      ) : (
        <View style={styles.card}>
          <View style={styles.profileHeader}>
            <View style={styles.avatar}>
              <Ionicons name="person" size={24} color={Colors.ink} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.driverName}>{user.name}</Text>
              <Text style={styles.driverMeta}>
                {user.phone} • Role: {user.role}
              </Text>
            </View>
            <TouchableOpacity style={styles.logoutBtn} onPress={logout}>
              <Ionicons name="log-out-outline" size={18} color={Colors.danger} />
            </TouchableOpacity>
          </View>
        </View>
      )}

      {/* Driver KYC Card */}
      <View style={styles.card}>
        <View style={styles.kycHeader}>
          <Text style={styles.cardTitle}>Driver KYC & Truck RC</Text>
          <View style={[styles.kycBadge, { borderColor: kycBadgeColor }]}>
            <Text style={[styles.kycBadgeText, { color: kycBadgeColor }]}>
              {kycStatus}
            </Text>
          </View>
        </View>

        <Text style={styles.label}>DRIVING LICENSE NO.</Text>
        <TextInput
          style={styles.input}
          value={licenseNo}
          onChangeText={setLicenseNo}
          placeholder="UP80-20190045123"
          placeholderTextColor={Colors.textMuted}
          autoCapitalize="characters"
        />

        <View style={styles.row}>
          <View style={{ flex: 1 }}>
            <Text style={styles.label}>VEHICLE REG.</Text>
            <TextInput
              style={styles.input}
              value={vehicleReg}
              onChangeText={setVehicleReg}
              placeholder="UP-80-FT-4821"
              placeholderTextColor={Colors.textMuted}
              autoCapitalize="characters"
            />
          </View>
          <View style={{ width: 120 }}>
            <Text style={styles.label}>CAPACITY (KG)</Text>
            <TextInput
              style={styles.input}
              value={capacityKg}
              onChangeText={setCapacityKg}
              keyboardType="number-pad"
              placeholder="5000"
              placeholderTextColor={Colors.textMuted}
            />
          </View>
        </View>

        <Text style={styles.label}>DL / RC DOCUMENT URL</Text>
        <View style={styles.docRow}>
          <TextInput
            style={[styles.input, { flex: 1, marginBottom: 0 }]}
            value={docUrl}
            onChangeText={setDocUrl}
            placeholder="https://..."
            placeholderTextColor={Colors.textMuted}
            autoCapitalize="none"
          />
          <TouchableOpacity style={styles.uploadBtn} onPress={handlePickKycDoc}>
            <Ionicons name="cloud-upload-outline" size={20} color={Colors.ink} />
          </TouchableOpacity>
        </View>

        <TouchableOpacity
          style={[styles.primaryBtn, { marginTop: 16 }]}
          onPress={handleSubmitKyc}
          disabled={kycLoading}
        >
          {kycLoading ? (
            <ActivityIndicator color={Colors.ink} />
          ) : (
            <Text style={styles.primaryBtnText}>Submit KYC for Verification</Text>
          )}
        </TouchableOpacity>
      </View>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.bg,
  },
  content: {
    padding: 16,
    paddingBottom: 36,
  },
  modeBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: Colors.surface,
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: Colors.border,
    marginBottom: 16,
  },
  modeTitle: {
    color: Colors.textPrimary,
    fontSize: 13,
    fontWeight: '700',
  },
  modeSubtitle: {
    color: Colors.textSecondary,
    fontSize: 11,
    marginTop: 2,
  },
  card: {
    backgroundColor: Colors.surface,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: Colors.border,
    marginBottom: 16,
    shadowColor: Colors.ink,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 2,
  },
  tabRow: {
    flexDirection: 'row',
    backgroundColor: Colors.surfaceElevated,
    borderRadius: 10,
    padding: 4,
    marginBottom: 16,
  },
  tabBtn: {
    flex: 1,
    paddingVertical: 10,
    alignItems: 'center',
    borderRadius: 8,
  },
  tabBtnActive: {
    backgroundColor: Colors.primary,
  },
  tabText: {
    color: Colors.textMuted,
    fontSize: 13,
    fontWeight: '700',
  },
  tabTextActive: {
    color: Colors.ink,
    fontWeight: '800',
  },
  cardTitle: {
    color: Colors.textPrimary,
    fontSize: 16,
    fontWeight: '800',
  },
  label: {
    color: Colors.textMuted,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.7,
    marginBottom: 6,
  },
  input: {
    backgroundColor: Colors.bg,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 11,
    color: Colors.textPrimary,
    fontSize: 14,
    marginBottom: 12,
  },
  row: {
    flexDirection: 'row',
    gap: 10,
  },
  docRow: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
  },
  uploadBtn: {
    backgroundColor: Colors.amberBg,
    borderWidth: 1,
    borderColor: Colors.primary,
    borderRadius: 10,
    padding: 11,
  },
  primaryBtn: {
    backgroundColor: Colors.primary,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
  },
  primaryBtnText: {
    color: Colors.ink,
    fontSize: 15,
    fontWeight: '800',
  },
  profileHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  driverName: {
    color: Colors.textPrimary,
    fontSize: 16,
    fontWeight: '800',
  },
  driverMeta: {
    color: Colors.textSecondary,
    fontSize: 12,
    marginTop: 2,
  },
  logoutBtn: {
    padding: 8,
    borderRadius: 8,
    backgroundColor: Colors.dangerBg,
  },
  kycHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  kycBadge: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  kycBadgeText: {
    fontSize: 11,
    fontWeight: '800',
  },
});
