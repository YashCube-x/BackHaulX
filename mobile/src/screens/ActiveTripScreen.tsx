import React, { useState } from 'react';
import {
  Alert,
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { OtpPodModal } from '../components/OtpPodModal';
import { useDriver } from '../context/DriverContext';
import { useGpsTelemetry } from '../hooks/useGpsTelemetry';
import { Colors } from '../theme/colors';
import { MatchedConsignment } from '../types/contracts';

export const ActiveTripScreen: React.FC = () => {
  const { activeTrip, updateConsignmentStatus, clearActiveTrip } = useDriver();
  const tripId = activeTrip?.trip.trip_id ?? null;

  const {
    location,
    isStreaming,
    packetsSent,
    lastSentAt,
    error: gpsError,
    toggleStreaming,
    getCurrentCoords,
  } = useGpsTelemetry(tripId);

  const [modalVisible, setModalVisible] = useState(false);
  const [modalMode, setModalMode] = useState<'PICKUP' | 'DELIVER'>('PICKUP');
  const [selectedConsignment, setSelectedConsignment] =
    useState<MatchedConsignment | null>(null);

  if (!activeTrip) {
    return (
      <View style={styles.emptyState}>
        <Ionicons name="map-outline" size={48} color={Colors.textMuted} />
        <Text style={styles.emptyTitle}>No Active Trip</Text>
        <Text style={styles.emptySubtitle}>
          Broadcast an empty return trip and accept a corridor bundle to start
          GPS telemetry and OTP verification.
        </Text>
      </View>
    );
  }

  const { trip, acceptData, consignmentStatuses } = activeTrip;

  const handleOpenGoogleMaps = async () => {
    const url = acceptData.google_maps_url;
    try {
      const supported = await Linking.canOpenURL(url);
      if (supported) {
        await Linking.openURL(url);
      } else {
        Alert.alert('Navigation URL', url);
      }
    } catch {
      Alert.alert('Unable to Open Maps', url);
    }
  };

  const openOtpModal = (
    consignment: MatchedConsignment,
    mode: 'PICKUP' | 'DELIVER'
  ) => {
    setSelectedConsignment(consignment);
    setModalMode(mode);
    setModalVisible(true);
  };

  const allDelivered = trip.matched_consignments.every(
    (c) =>
      consignmentStatuses[c.id] === 'DELIVERED' ||
      consignmentStatuses[c.id] === 'SETTLED'
  );

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {/* Trip Summary Header */}
      <View style={styles.tripBanner}>
        <View>
          <Text style={styles.tripTitle}>Trip #{trip.trip_id} • ASSIGNED</Text>
          <Text style={styles.tripSub}>
            60% Advance Credited: ₹
            {acceptData.advance_amount.toLocaleString('en-IN')}
          </Text>
        </View>
        <TouchableOpacity
          style={styles.mapsBtn}
          onPress={handleOpenGoogleMaps}
          activeOpacity={0.85}
        >
          <Ionicons name="navigate" size={16} color="#FFFFFF" />
          <Text style={styles.mapsBtnText}>Google Maps</Text>
        </TouchableOpacity>
      </View>

      {/* Live GPS Telemetry Panel */}
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <View style={styles.liveTitleRow}>
            <View
              style={[
                styles.dot,
                { backgroundColor: isStreaming ? Colors.emerald : Colors.textMuted },
              ]}
            />
            <Text style={styles.cardTitle}>Live GPS Telemetry (5s)</Text>
          </View>
          <TouchableOpacity
            style={[
              styles.streamToggleBtn,
              isStreaming ? styles.streamStop : styles.streamStart,
            ]}
            onPress={toggleStreaming}
          >
            <Text style={styles.streamToggleText}>
              {isStreaming ? 'Pause Stream' : 'Start Stream'}
            </Text>
          </TouchableOpacity>
        </View>

        <View style={styles.gpsGrid}>
          <View style={styles.gpsCell}>
            <Text style={styles.gpsLabel}>LAT / LON</Text>
            <Text style={styles.gpsValue}>
              {location.lat.toFixed(4)}, {location.lon.toFixed(4)}
            </Text>
          </View>
          <View style={styles.gpsCell}>
            <Text style={styles.gpsLabel}>SPEED</Text>
            <Text style={styles.gpsValue}>{location.speed_kmh} km/h</Text>
          </View>
          <View style={styles.gpsCell}>
            <Text style={styles.gpsLabel}>PACKETS</Text>
            <Text style={styles.gpsValue}>{packetsSent}</Text>
          </View>
        </View>

        {lastSentAt && (
          <Text style={styles.lastPingText}>Last GPS ping: {lastSentAt}</Text>
        )}
        {gpsError && <Text style={styles.errorText}>{gpsError}</Text>}
      </View>

      {/* Consignment Stops: Geofenced OTP + e-PoD */}
      <Text style={styles.sectionLabel}>CONSIGNMENT STOPS & OTP VERIFICATION</Text>
      {trip.matched_consignments.map((item) => {
        const status = consignmentStatuses[item.id] ?? 'ASSIGNED';
        const isPickedUp = status === 'PICKED_UP' || status === 'IN_TRANSIT';
        const isDelivered = status === 'DELIVERED' || status === 'SETTLED';

        return (
          <View key={item.id} style={styles.stopCard}>
            <View style={styles.stopHeader}>
              <Text style={styles.stopTitle}>
                #{item.id} • {item.title}
              </Text>
              <View
                style={[
                  styles.statusPill,
                  {
                    backgroundColor: isDelivered
                      ? Colors.emeraldBg
                      : isPickedUp
                      ? Colors.infoBg
                      : Colors.amberBg,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.statusText,
                    {
                      color: isDelivered
                        ? Colors.emerald
                        : isPickedUp
                        ? Colors.info
                        : Colors.ink,
                    },
                  ]}
                >
                  {status}
                </Text>
              </View>
            </View>

            <Text style={styles.stopRoute}>
              Pickup: {item.pickup_name}
            </Text>
            <Text style={styles.stopRoute}>
              Dropoff: {item.dropoff_name}
            </Text>

            <View style={styles.stopActions}>
              <TouchableOpacity
                style={[
                  styles.actionBtn,
                  status !== 'ASSIGNED' && styles.actionBtnDisabled,
                ]}
                disabled={status !== 'ASSIGNED'}
                onPress={() => openOtpModal(item, 'PICKUP')}
              >
                <Ionicons
                  name="key-outline"
                  size={16}
                  color={status === 'ASSIGNED' ? Colors.ink : Colors.textMuted}
                />
                <Text
                  style={[
                    styles.actionBtnText,
                    status !== 'ASSIGNED' && styles.actionBtnTextDisabled,
                  ]}
                >
                  Pickup OTP
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.actionBtn,
                  styles.deliverBtn,
                  (!isPickedUp || isDelivered) && styles.actionBtnDisabled,
                ]}
                disabled={!isPickedUp || isDelivered}
                onPress={() => openOtpModal(item, 'DELIVER')}
              >
                <Ionicons
                  name="camera-outline"
                  size={16}
                  color={isPickedUp && !isDelivered ? '#FFFFFF' : Colors.textMuted}
                />
                <Text
                  style={[
                    styles.deliverBtnText,
                    (!isPickedUp || isDelivered) && styles.actionBtnTextDisabled,
                  ]}
                >
                  Drop OTP + e-PoD
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        );
      })}

      {allDelivered && (
        <View style={styles.completeBox}>
          <Ionicons name="checkmark-done-circle" size={28} color={Colors.emerald} />
          <Text style={styles.completeTitle}>All Deliveries Verified!</Text>
          <Text style={styles.completeSub}>
            40% final settlement has been credited to your Earnings Ledger.
          </Text>
          <TouchableOpacity
            style={styles.finishBtn}
            onPress={clearActiveTrip}
          >
            <Text style={styles.finishBtnText}>Close Completed Trip</Text>
          </TouchableOpacity>
        </View>
      )}

      <OtpPodModal
        visible={modalVisible}
        mode={modalMode}
        consignment={selectedConsignment}
        getCurrentCoords={getCurrentCoords}
        onClose={() => setModalVisible(false)}
        onVerified={(id, newStatus) => updateConsignmentStatus(id, newStatus)}
      />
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
    paddingBottom: 40,
  },
  emptyState: {
    flex: 1,
    backgroundColor: Colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
  },
  emptyTitle: {
    color: Colors.textPrimary,
    fontSize: 18,
    fontWeight: '800',
    marginTop: 12,
  },
  emptySubtitle: {
    color: Colors.textSecondary,
    fontSize: 13,
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 20,
  },
  tripBanner: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: Colors.surface,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1.5,
    borderColor: Colors.emerald,
    marginBottom: 14,
  },
  tripTitle: {
    color: Colors.textPrimary,
    fontSize: 16,
    fontWeight: '800',
  },
  tripSub: {
    color: Colors.emerald,
    fontSize: 12,
    fontWeight: '600',
    marginTop: 2,
  },
  mapsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Colors.info,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
  },
  mapsBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  card: {
    backgroundColor: Colors.surface,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: Colors.border,
    marginBottom: 16,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  liveTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  dot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  cardTitle: {
    color: Colors.textPrimary,
    fontSize: 14,
    fontWeight: '800',
  },
  streamToggleBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
  },
  streamStart: {
    backgroundColor: Colors.emerald,
  },
  streamStop: {
    backgroundColor: Colors.danger,
  },
  streamToggleText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },
  gpsGrid: {
    flexDirection: 'row',
    gap: 8,
  },
  gpsCell: {
    flex: 1,
    backgroundColor: Colors.bg,
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  gpsLabel: {
    color: Colors.textMuted,
    fontSize: 10,
    fontWeight: '700',
  },
  gpsValue: {
    color: Colors.textPrimary,
    fontSize: 12,
    fontWeight: '700',
    marginTop: 3,
  },
  lastPingText: {
    color: Colors.textSecondary,
    fontSize: 11,
    marginTop: 8,
  },
  errorText: {
    color: Colors.danger,
    fontSize: 11,
    marginTop: 6,
  },
  sectionLabel: {
    color: Colors.textMuted,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8,
    marginBottom: 8,
  },
  stopCard: {
    backgroundColor: Colors.surface,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: Colors.border,
    marginBottom: 12,
  },
  stopHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
    gap: 8,
  },
  stopTitle: {
    color: Colors.textPrimary,
    fontSize: 14,
    fontWeight: '700',
    flex: 1,
  },
  statusPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  statusText: {
    fontSize: 10,
    fontWeight: '800',
  },
  stopRoute: {
    color: Colors.textSecondary,
    fontSize: 12,
    marginBottom: 3,
  },
  stopActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 10,
  },
  actionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: Colors.primary,
    paddingVertical: 11,
    borderRadius: 10,
  },
  deliverBtn: {
    backgroundColor: Colors.emerald,
  },
  actionBtnDisabled: {
    backgroundColor: Colors.surfaceElevated,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  actionBtnText: {
    color: Colors.ink,
    fontSize: 13,
    fontWeight: '800',
  },
  deliverBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  actionBtnTextDisabled: {
    color: Colors.textMuted,
  },
  completeBox: {
    backgroundColor: Colors.emeraldBg,
    borderRadius: 16,
    padding: 18,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: Colors.emerald,
    marginTop: 8,
  },
  completeTitle: {
    color: Colors.textPrimary,
    fontSize: 16,
    fontWeight: '800',
    marginTop: 6,
  },
  completeSub: {
    color: Colors.textSecondary,
    fontSize: 12,
    textAlign: 'center',
    marginTop: 4,
    marginBottom: 12,
  },
  finishBtn: {
    backgroundColor: Colors.emerald,
    paddingHorizontal: 20,
    paddingVertical: 11,
    borderRadius: 10,
  },
  finishBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
});
