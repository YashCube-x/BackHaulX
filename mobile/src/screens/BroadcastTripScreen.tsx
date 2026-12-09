import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { apiClient, BackHaulApiError } from '../api/client';
import { DetourOfferCard } from '../components/DetourOfferCard';
import { useDriver } from '../context/DriverContext';
import { Colors } from '../theme/colors';

interface CorridorPreset {
  label: string;
  originName: string;
  originLat: string;
  originLon: string;
  destName: string;
  destLat: string;
  destLon: string;
}

const CORRIDOR_PRESETS: CorridorPreset[] = [
  {
    label: 'Agra ➔ Kanpur',
    originName: 'Agra Transport Nagar',
    originLat: '27.1767',
    originLon: '78.0081',
    destName: 'Kanpur Fazalganj',
    destLat: '26.4499',
    destLon: '80.3319',
  },
  {
    label: 'Pune ➔ Nashik',
    originName: 'Chakan MIDC, Pune',
    originLat: '18.7606',
    originLon: '73.8636',
    destName: 'Satpur MIDC, Nashik',
    destLat: '19.9975',
    destLon: '73.7898',
  },
  {
    label: 'Delhi ➔ Jaipur',
    originName: 'Sanjay Gandhi Transport Nagar',
    originLat: '28.7408',
    originLon: '77.1526',
    destName: 'VKI Area, Jaipur',
    destLat: '26.9855',
    destLon: '75.7768',
  },
];

export const BroadcastTripScreen: React.FC<{
  onNavigateToActiveTrip?: () => void;
}> = ({ onNavigateToActiveTrip }) => {
  const { currentOffer, setCurrentOffer, activateTrip } = useDriver();

  const [originName, setOriginName] = useState(CORRIDOR_PRESETS[0].originName);
  const [originLat, setOriginLat] = useState(CORRIDOR_PRESETS[0].originLat);
  const [originLon, setOriginLon] = useState(CORRIDOR_PRESETS[0].originLon);
  const [destName, setDestName] = useState(CORRIDOR_PRESETS[0].destName);
  const [destLat, setDestLat] = useState(CORRIDOR_PRESETS[0].destLat);
  const [destLon, setDestLon] = useState(CORRIDOR_PRESETS[0].destLon);
  const [capacityKg, setCapacityKg] = useState('3500');
  const [deadlineMinutes, setDeadlineMinutes] = useState('360');
  const [searching, setSearching] = useState(false);
  const [offerSubmitting, setOfferSubmitting] = useState(false);

  const applyPreset = (preset: CorridorPreset) => {
    setOriginName(preset.originName);
    setOriginLat(preset.originLat);
    setOriginLon(preset.originLon);
    setDestName(preset.destName);
    setDestLat(preset.destLat);
    setDestLon(preset.destLon);
  };

  const handleBroadcast = async () => {
    const cap = Number(capacityKg);
    const deadline = Number(deadlineMinutes);
    if (!originName.trim() || !destName.trim() || cap <= 0 || deadline <= 0) {
      Alert.alert(
        'Missing Fields',
        'Please provide origin, destination, capacity (kg), and deadline (minutes).'
      );
      return;
    }

    setSearching(true);
    try {
      const match = await apiClient.matchTrip({
        origin_name: originName.trim(),
        origin_lat: Number(originLat) || 27.1767,
        origin_lon: Number(originLon) || 78.0081,
        dest_name: destName.trim(),
        dest_lat: Number(destLat) || 26.4499,
        dest_lon: Number(destLon) || 80.3319,
        vehicle_capacity_kg: cap,
        deadline_minutes: deadline,
        buffer_meters: 15000, // 15 km PostGIS corridor buffer per PRD
      });
      setCurrentOffer(match);
    } catch (err) {
      const msg =
        err instanceof BackHaulApiError
          ? `${err.error_code}: ${err.message}`
          : err instanceof Error
          ? err.message
          : 'Failed to match return trip';
      Alert.alert('Corridor Match Error', msg);
    } finally {
      setSearching(false);
    }
  };

  const handleAcceptOffer = async (tripId: number) => {
    if (!currentOffer) return;
    setOfferSubmitting(true);
    try {
      const acceptRes = await apiClient.acceptTrip(tripId);
      activateTrip(currentOffer, acceptRes);
      Alert.alert(
        'Bundle Locked!',
        `₹${acceptRes.advance_amount.toLocaleString('en-IN')} (60% UPI Advance) triggered. Proceed to Active Trip.`
      );
      onNavigateToActiveTrip?.();
    } catch (err) {
      if (err instanceof BackHaulApiError && err.status === 409) {
        Alert.alert(
          'Load Already Taken (409)',
          err.message || 'Another driver accepted this consignment first.'
        );
        setCurrentOffer(null);
      } else {
        Alert.alert(
          'Accept Failed',
          err instanceof Error ? err.message : 'Unable to lock bundle'
        );
      }
    } finally {
      setOfferSubmitting(false);
    }
  };

  const handleDeclineOffer = async (tripId: number) => {
    setOfferSubmitting(true);
    try {
      await apiClient.declineTrip(tripId);
      setCurrentOffer(null);
    } catch (err) {
      Alert.alert(
        'Decline Error',
        err instanceof Error ? err.message : 'Unable to decline'
      );
    } finally {
      setOfferSubmitting(false);
    }
  };

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <Text style={styles.heading}>Broadcast Empty Return Trip</Text>
      <Text style={styles.subheading}>
        15 km highway corridor pruning • OR-Tools PDPTW bundling
      </Text>

      {/* Quick Presets */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.presetScroll}
      >
        {CORRIDOR_PRESETS.map((preset) => (
          <TouchableOpacity
            key={preset.label}
            style={styles.presetChip}
            onPress={() => applyPreset(preset)}
          >
            <Ionicons name="navigate-outline" size={14} color={Colors.ink} />
            <Text style={styles.presetText}>{preset.label}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      <View style={styles.card}>
        <Text style={styles.label}>ORIGIN (EMPTY TRUCK LOCATION)</Text>
        <TextInput
          style={styles.input}
          value={originName}
          onChangeText={setOriginName}
          placeholder="Agra Transport Nagar"
          placeholderTextColor={Colors.textMuted}
        />

        <Text style={styles.label}>DESTINATION (HOME BASE)</Text>
        <TextInput
          style={styles.input}
          value={destName}
          onChangeText={setDestName}
          placeholder="Kanpur Fazalganj"
          placeholderTextColor={Colors.textMuted}
        />

        <View style={styles.row}>
          <View style={{ flex: 1 }}>
            <Text style={styles.label}>AVAILABLE CAPACITY (KG)</Text>
            <TextInput
              style={styles.input}
              value={capacityKg}
              onChangeText={setCapacityKg}
              keyboardType="number-pad"
              placeholder="3500"
              placeholderTextColor={Colors.textMuted}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.label}>DEADLINE (MINUTES)</Text>
            <TextInput
              style={styles.input}
              value={deadlineMinutes}
              onChangeText={setDeadlineMinutes}
              keyboardType="number-pad"
              placeholder="360"
              placeholderTextColor={Colors.textMuted}
            />
          </View>
        </View>

        <TouchableOpacity
          style={styles.broadcastBtn}
          onPress={handleBroadcast}
          disabled={searching}
        >
          {searching ? (
            <ActivityIndicator color={Colors.ink} />
          ) : (
            <>
              <Ionicons name="radio-outline" size={20} color={Colors.ink} />
              <Text style={styles.broadcastBtnText}>
                Find Corridor Loads (15 km)
              </Text>
            </>
          )}
        </TouchableOpacity>
      </View>

      {currentOffer && (
        <DetourOfferCard
          offer={currentOffer}
          onAccept={handleAcceptOffer}
          onDecline={handleDeclineOffer}
          isSubmitting={offerSubmitting}
        />
      )}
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
  heading: {
    color: Colors.textPrimary,
    fontSize: 20,
    fontWeight: '800',
  },
  subheading: {
    color: Colors.textSecondary,
    fontSize: 12,
    marginTop: 2,
    marginBottom: 12,
  },
  presetScroll: {
    marginBottom: 12,
  },
  presetChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
    marginRight: 8,
  },
  presetText: {
    color: Colors.textPrimary,
    fontSize: 12,
    fontWeight: '700',
  },
  card: {
    backgroundColor: Colors.surface,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: Colors.border,
    shadowColor: Colors.ink,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 2,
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
  broadcastBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Colors.primary,
    borderRadius: 12,
    paddingVertical: 14,
    marginTop: 4,
  },
  broadcastBtnText: {
    color: Colors.ink,
    fontSize: 15,
    fontWeight: '800',
  },
});
