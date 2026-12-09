import React from 'react';
import { FlatList, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useDriver } from '../context/DriverContext';
import { Colors } from '../theme/colors';
import { EarningsLedgerEntry } from '../types/contracts';

export const EarningsLedgerScreen: React.FC = () => {
  const { ledgerEntries } = useDriver();

  const totalCredited = ledgerEntries
    .filter((e) => e.status === 'CREDITED')
    .reduce((sum, e) => sum + e.amount_inr, 0);

  const pendingPod = ledgerEntries
    .filter((e) => e.status !== 'CREDITED')
    .reduce((sum, e) => sum + e.amount_inr, 0);

  const renderEntry = ({ item }: { item: EarningsLedgerEntry }) => {
    const isCredited = item.status === 'CREDITED';
    return (
      <View style={styles.entryCard}>
        <View style={styles.entryTop}>
          <View style={styles.entryTitleRow}>
            <Ionicons
              name={
                item.type === 'ADVANCE_60'
                  ? 'flash-outline'
                  : 'checkmark-done-outline'
              }
              size={18}
              color={isCredited ? Colors.emerald : Colors.ink}
            />
            <Text style={styles.entryTitle}>
              Trip #{item.trip_id} •{' '}
              {item.type === 'ADVANCE_60' ? '60% Fuel Advance' : '40% Settlement'}
            </Text>
          </View>
          <Text
            style={[
              styles.entryAmount,
              { color: isCredited ? Colors.emerald : Colors.ink },
            ]}
          >
            +₹{item.amount_inr.toLocaleString('en-IN')}
          </Text>
        </View>

        <Text style={styles.entryCorridor}>{item.corridor}</Text>
        <View style={styles.entryBottom}>
          <Text style={styles.entryNote}>{item.note}</Text>
          <View
            style={[
              styles.statusBadge,
              {
                backgroundColor: isCredited ? Colors.emeraldBg : Colors.amberBg,
              },
            ]}
          >
            <Text
              style={[
                styles.statusBadgeText,
                { color: isCredited ? Colors.emerald : Colors.ink },
              ]}
            >
              {item.status}
            </Text>
          </View>
        </View>
        <Text style={styles.entryTime}>{item.timestamp}</Text>
      </View>
    );
  };

  return (
    <View style={styles.container}>
      {/* Summary Header */}
      <View style={styles.summaryRow}>
        <View style={[styles.summaryCard, styles.creditedCard]}>
          <Text style={styles.summaryLabel}>CREDITED EARNINGS</Text>
          <Text style={styles.summaryValue}>
            ₹{totalCredited.toLocaleString('en-IN')}
          </Text>
          <Text style={styles.summaryHint}>UPI Instant Payouts</Text>
        </View>
        <View style={styles.summaryCard}>
          <Text style={styles.summaryLabel}>ESCROW / PENDING e-PoD</Text>
          <Text style={[styles.summaryValue, { color: Colors.ink }]}>
            ₹{pendingPod.toLocaleString('en-IN')}
          </Text>
          <Text style={styles.summaryHint}>Releases on Delivery</Text>
        </View>
      </View>

      <Text style={styles.sectionLabel}>SETTLEMENT LEDGER</Text>
      <FlatList
        data={ledgerEntries}
        keyExtractor={(item) => item.id}
        renderItem={renderEntry}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.bg,
    paddingHorizontal: 16,
    paddingTop: 16,
  },
  summaryRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 18,
  },
  summaryCard: {
    flex: 1,
    backgroundColor: Colors.surface,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  creditedCard: {
    borderColor: 'rgba(16, 185, 129, 0.45)',
    backgroundColor: Colors.emeraldBg,
  },
  summaryLabel: {
    color: Colors.textMuted,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.7,
  },
  summaryValue: {
    color: Colors.textPrimary,
    fontSize: 22,
    fontWeight: '800',
    marginVertical: 4,
  },
  summaryHint: {
    color: Colors.textSecondary,
    fontSize: 11,
  },
  sectionLabel: {
    color: Colors.textMuted,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8,
    marginBottom: 10,
  },
  listContent: {
    paddingBottom: 32,
  },
  entryCard: {
    backgroundColor: Colors.surface,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: Colors.border,
    marginBottom: 10,
  },
  entryTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  entryTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
  },
  entryTitle: {
    color: Colors.textPrimary,
    fontSize: 14,
    fontWeight: '700',
  },
  entryAmount: {
    fontSize: 16,
    fontWeight: '800',
  },
  entryCorridor: {
    color: Colors.textSecondary,
    fontSize: 12,
    marginTop: 4,
  },
  entryBottom: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 8,
    gap: 8,
  },
  entryNote: {
    color: Colors.textMuted,
    fontSize: 11,
    flex: 1,
  },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  statusBadgeText: {
    fontSize: 10,
    fontWeight: '800',
  },
  entryTime: {
    color: Colors.textMuted,
    fontSize: 10,
    marginTop: 6,
  },
});
