import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import { apiClient, BackHaulApiError } from '../api/client';
import { Colors } from '../theme/colors';
import { ConsignmentStatus, MatchedConsignment } from '../types/contracts';

interface OtpPodModalProps {
  visible: boolean;
  mode: 'PICKUP' | 'DELIVER';
  consignment: MatchedConsignment | null;
  getCurrentCoords: () => Promise<{ lat: number; lon: number }>;
  onClose: () => void;
  onVerified: (consignmentId: number, newStatus: ConsignmentStatus) => void;
}

export const OtpPodModal: React.FC<OtpPodModalProps> = ({
  visible,
  mode,
  consignment,
  getCurrentCoords,
  onClose,
  onVerified,
}) => {
  const [otp, setOtp] = useState<string>('');
  const [podPhotoUrl, setPodPhotoUrl] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);

  if (!consignment) return null;

  const handleCapturePodPhoto = async () => {
    try {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (perm.status !== 'granted') {
        // Provide a simulator-friendly fallback URI
        setPodPhotoUrl(`https://cdn.backhaulx.in/pod/mock-${consignment.id}.jpg`);
        Alert.alert(
          'Camera Permission Unavailable',
          'Attached simulated e-PoD photo URL for testing.'
        );
        return;
      }

      const result = await ImagePicker.launchCameraAsync({
        quality: 0.6,
        allowsEditing: false,
      });

      if (!result.canceled && result.assets[0]?.uri) {
        setPodPhotoUrl(result.assets[0].uri);
      }
    } catch {
      setPodPhotoUrl(`https://cdn.backhaulx.in/pod/mock-${consignment.id}.jpg`);
    }
  };

  const handleSubmit = async () => {
    if (otp.trim().length !== 4) {
      Alert.alert('Invalid OTP', 'Please enter the 4-digit OTP.');
      return;
    }

    if (mode === 'DELIVER' && !podPhotoUrl) {
      Alert.alert(
        'e-PoD Photo Required',
        'Please capture Proof of Delivery (e-PoD) photo before verifying dropoff.'
      );
      return;
    }

    setSubmitting(true);
    try {
      const coords = await getCurrentCoords();
      if (mode === 'PICKUP') {
        const res = await apiClient.verifyPickup(consignment.id, {
          otp: otp.trim(),
          lat: coords.lat,
          lon: coords.lon,
        });
        onVerified(consignment.id, res.status);
      } else {
        const res = await apiClient.verifyDelivery(consignment.id, {
          otp: otp.trim(),
          pod_photo_url: podPhotoUrl,
          lat: coords.lat,
          lon: coords.lon,
        });
        onVerified(consignment.id, res.status);
      }
      setOtp('');
      setPodPhotoUrl('');
      onClose();
    } catch (err) {
      const msg =
        err instanceof BackHaulApiError
          ? `${err.error_code}: ${err.message}`
          : err instanceof Error
          ? err.message
          : 'Verification failed';
      Alert.alert('Verification Failed', msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide">
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <Text style={styles.title}>
              {mode === 'PICKUP'
                ? 'Geofenced Pickup OTP'
                : 'Delivery OTP & e-PoD'}
            </Text>
            <TouchableOpacity onPress={onClose}>
              <Ionicons name="close" size={24} color={Colors.textSecondary} />
            </TouchableOpacity>
          </View>

          <Text style={styles.subtitle}>
            #{consignment.id} • {consignment.title}
          </Text>
          <Text style={styles.locationHint}>
            {mode === 'PICKUP'
              ? `Pickup: ${consignment.pickup_name}`
              : `Dropoff: ${consignment.dropoff_name}`}
          </Text>

          <Text style={styles.inputLabel}>4-DIGIT VERIFICATION OTP</Text>
          <TextInput
            style={styles.otpInput}
            value={otp}
            onChangeText={setOtp}
            placeholder="e.g. 4829"
            placeholderTextColor={Colors.textMuted}
            keyboardType="number-pad"
            maxLength={4}
          />

          {mode === 'DELIVER' && (
            <View style={styles.podSection}>
              <Text style={styles.inputLabel}>PROOF OF DELIVERY (e-PoD)</Text>
              <TouchableOpacity
                style={styles.cameraBtn}
                onPress={handleCapturePodPhoto}
              >
                <Ionicons name="camera" size={20} color={Colors.ink} />
                <Text style={styles.cameraBtnText}>
                  {podPhotoUrl ? 'Retake e-PoD Photo' : 'Capture e-PoD Photo'}
                </Text>
              </TouchableOpacity>

              {podPhotoUrl ? (
                <View style={styles.podPreview}>
                  {podPhotoUrl.startsWith('file://') ? (
                    <Image
                      source={{ uri: podPhotoUrl }}
                      style={styles.previewImg}
                    />
                  ) : (
                    <Ionicons
                      name="document-attach"
                      size={20}
                      color={Colors.emerald}
                    />
                  )}
                  <Text style={styles.podUrlText} numberOfLines={1}>
                    {podPhotoUrl}
                  </Text>
                </View>
              ) : null}
            </View>
          )}

          <TouchableOpacity
            style={styles.submitBtn}
            onPress={handleSubmit}
            disabled={submitting}
          >
            {submitting ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.submitBtnText}>
                {mode === 'PICKUP'
                  ? 'Verify Pickup & Attach GPS'
                  : 'Complete Delivery & Release 40%'}
              </Text>
            )}
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.72)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: Colors.surface,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 20,
    borderTopWidth: 1,
    borderColor: Colors.border,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  title: {
    color: Colors.textPrimary,
    fontSize: 18,
    fontWeight: '800',
  },
  subtitle: {
    color: Colors.ink,
    fontSize: 13,
    fontWeight: '700',
  },
  locationHint: {
    color: Colors.textSecondary,
    fontSize: 12,
    marginBottom: 16,
    marginTop: 2,
  },
  inputLabel: {
    color: Colors.textMuted,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8,
    marginBottom: 6,
  },
  otpInput: {
    backgroundColor: Colors.bg,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: Colors.textPrimary,
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: 8,
    textAlign: 'center',
    marginBottom: 16,
  },
  podSection: {
    marginBottom: 16,
  },
  cameraBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Colors.amberBg,
    borderWidth: 1,
    borderColor: Colors.primary,
    borderRadius: 12,
    paddingVertical: 12,
  },
  cameraBtnText: {
    color: Colors.ink,
    fontSize: 14,
    fontWeight: '700',
  },
  podPreview: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 8,
    backgroundColor: Colors.emeraldBg,
    padding: 10,
    borderRadius: 10,
  },
  previewImg: {
    width: 32,
    height: 32,
    borderRadius: 6,
  },
  podUrlText: {
    color: Colors.emerald,
    fontSize: 12,
    flex: 1,
  },
  submitBtn: {
    backgroundColor: Colors.emerald,
    borderRadius: 12,
    paddingVertical: 15,
    alignItems: 'center',
    marginBottom: 12,
  },
  submitBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },
});
