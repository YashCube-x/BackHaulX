import React from 'react';
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors } from '../theme/colors';
import { TripMatchResponse } from '../types/contracts';

interface DetourOfferCardProps {
  offer: TripMatchResponse;
  onAccept: (tripId: number) => void;
  onDecline: (tripId: number) => void;
  isSubmitting: boolean;
}

export const DetourOfferCard: React.FC<DetourOfferCardProps> = ({
  offer,
  onAccept,
  onDecline,
  isSubmitting,
}) => {
  const totalDetourKm =
    offer.economics.detour_km ??
    offer.route_steps.reduce((acc, step) => acc + (step.detour_km ?? 0), 0);

  const totalWeightKg = offer.matched_consignments.reduce(
    (acc, item) => acc + item.weight_kg,
    0
  );

  return (
    <View style={styles.card}>
      <View style={styles.headerRow}>
        <View style={styles.badge}>
          <Ionicons name="flash" size={14} color={Colors.ink} />
          <Text style={styles.badgeText}>CORRIDOR BUNDLE #{offer.trip_id}</Text>
        </View>
        <Text style={styles.stopsCount}>
          {offer.matched_consignments.length} Loads • {totalWeightKg} kg
        </Text>
      </View>

      {/* Net Profit Hero */}
      <View style={styles.profitBox}>
        <Text style={styles.profitLabel}>ESTIMATED NET PROFIT</Text>
        <Text style={styles.profitValue}>
          ₹{offer.economics.net_profit.toLocaleString('en-IN')}
        </Text>
        <Text style={styles.advanceHint}>
          ₹{offer.economics.advance_60_pct.toLocaleString('en-IN')} (60% UPI
          Advance) released immediately on Accept
        </Text>
      </View>

      {/* Economics Breakdown */}
      <View style={styles.metricsRow}>
        <View style={styles.metricCell}>
          <Text style={styles.metricLabel}>Gross Billing</Text>
          <Text style={styles.metricValue}>
            ₹{offer.economics.gross_billing.toLocaleString('en-IN')}
          </Text>
        </View>
        <View style={styles.metricDivider} />
        <View style={styles.metricCell}>
          <Text style={styles.metricLabel}>Extra Detour</Text>
          <Text style={styles.metricValue}>{totalDetourKm.toFixed(1)} km</Text>
        </View>
        <View style={styles.metricDivider} />
        <View style={styles.metricCell}>
          <Text style={styles.metricLabel}>Detour Cost</Text>
          <Text style={[styles.metricValue, { color: Colors.ink }]}>
            -₹{offer.economics.detour_cost.toLocaleString('en-IN')}
          </Text>
        </View>
      </View>

      {/* Matched Consignments */}
      <Text style={styles.sectionLabel}>MATCHED MSME CONSIGNMENTS</Text>
      {offer.matched_consignments.map((item) => (
        <View key={item.id} style={styles.consignmentRow}>
          <View style={styles.consignmentHeader}>
            <Text style={styles.consignmentTitle} numberOfLines={1}>
              {item.title}
            </Text>
            <Text style={styles.consignmentWeight}>{item.weight_kg} kg</Text>
          </View>
          <Text style={styles.consignmentRoute} numberOfLines={1}>
            {item.pickup_name} ➔ {item.dropoff_name}
          </Text>
        </View>
      ))}

      {/* Action Buttons */}
      <View style={styles.actionsRow}>
        <TouchableOpacity
          style={[styles.btn, styles.declineBtn]}
          onPress={() => onDecline(offer.trip_id)}
          disabled={isSubmitting}
          activeOpacity={0.8}
        >
          <Ionicons name="close-circle-outline" size={18} color={Colors.danger} />
          <Text style={styles.declineText}>Decline</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.btn, styles.acceptBtn]}
          onPress={() => onAccept(offer.trip_id)}
          disabled={isSubmitting}
          activeOpacity={0.85}
        >
          {isSubmitting ? (
            <ActivityIndicator color="#FFFFFF" size="small" />
          ) : (
            <>
              <Ionicons name="checkmark-circle" size={18} color="#FFFFFF" />
              <Text style={styles.acceptText}>Accept & Lock</Text>
            </>
          )}
        </TouchableOpacity>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    backgroundColor: Colors.surface,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1.5,
    borderColor: Colors.primary,
    marginTop: 16,
    shadowColor: Colors.ink,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.07,
    shadowRadius: 10,
    elevation: 3,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: Colors.primary,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  badgeText: {
    color: Colors.ink,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  stopsCount: {
    color: Colors.textSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
  profitBox: {
    backgroundColor: Colors.emeraldBg,
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: 'rgba(16, 185, 129, 0.35)',
    marginBottom: 14,
  },
  profitLabel: {
    color: Colors.emerald,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8,
  },
  profitValue: {
    color: Colors.textPrimary,
    fontSize: 30,
    fontWeight: '800',
    marginVertical: 2,
  },
  advanceHint: {
    color: Colors.textSecondary,
    fontSize: 12,
  },
  metricsRow: {
    flexDirection: 'row',
    backgroundColor: Colors.surfaceElevated,
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 8,
    marginBottom: 14,
    alignItems: 'center',
  },
  metricCell: {
    flex: 1,
    alignItems: 'center',
  },
  metricDivider: {
    width: 1,
    height: 28,
    backgroundColor: Colors.border,
  },
  metricLabel: {
    color: Colors.textMuted,
    fontSize: 11,
    marginBottom: 4,
  },
  metricValue: {
    color: Colors.textPrimary,
    fontSize: 15,
    fontWeight: '700',
  },
  sectionLabel: {
    color: Colors.textMuted,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8,
    marginBottom: 8,
  },
  consignmentRow: {
    backgroundColor: Colors.bg,
    borderRadius: 10,
    padding: 10,
    borderWidth: 1,
    borderColor: Colors.border,
    marginBottom: 8,
  },
  consignmentHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  consignmentTitle: {
    color: Colors.textPrimary,
    fontSize: 13,
    fontWeight: '700',
    flex: 1,
    marginRight: 8,
  },
  consignmentWeight: {
    color: Colors.ink,
    backgroundColor: Colors.amberBg,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
    fontSize: 11,
    fontWeight: '800',
  },
  consignmentRoute: {
    color: Colors.textSecondary,
    fontSize: 12,
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 8,
  },
  btn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 14,
    borderRadius: 12,
  },
  declineBtn: {
    backgroundColor: Colors.dangerBg,
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.4)',
  },
  declineText: {
    color: Colors.danger,
    fontSize: 15,
    fontWeight: '700',
  },
  acceptBtn: {
    backgroundColor: Colors.emerald,
  },
  acceptText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },
});
