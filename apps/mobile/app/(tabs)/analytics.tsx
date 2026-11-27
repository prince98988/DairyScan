import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getAnalytics, type Analytics, type AnalyticsPeriod } from '@/lib/api';
import { useAuth } from '@/lib/auth';

const green = '#245B45';
const periods: Array<{ value: AnalyticsPeriod; label: string }> = [
  { value: 'today', label: 'Today' },
  { value: '7d', label: '7 days' },
  { value: '30d', label: '30 days' },
  { value: 'all', label: 'All time' },
];

const formatINR = (amount: number) => new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 2,
}).format(amount);

export default function AnalyticsScreen() {
  const { isAdmin } = useAuth();
  const [period, setPeriod] = useState<AnalyticsPeriod>('today');
  const [analytics, setAnalytics] = useState<Analytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    setLoading(true);
    setError('');
    setAnalytics(null);
    try {
      setAnalytics(await getAnalytics(period));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not load analytics.');
    } finally {
      setLoading(false);
    }
  }, [period]);

  useFocusEffect(useCallback(() => { void refresh(); }, [refresh]));

  const maxUnitsSold = Math.max(1, ...(analytics?.topProducts.map((product) => product.unitsSold) ?? []));

  return (
    <SafeAreaView edges={['top']} style={styles.safe}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.eyebrow}>{isAdmin ? 'ADMIN' : 'SHOPKEEPER'} ANALYTICS</Text>
        <Text style={styles.title}>Sales & products</Text>
        <Text style={styles.subtitle}>{isAdmin ? 'Sales across all accounts and combined inventory.' : 'Your sales and inventory.'}</Text>

        <View style={styles.periodRow}>
          {periods.map((option) => (
            <Pressable key={option.value} onPress={() => setPeriod(option.value)} style={[styles.periodButton, period === option.value && styles.periodSelected]}>
              <Text style={[styles.periodText, period === option.value && styles.periodTextSelected]}>{option.label}</Text>
            </Pressable>
          ))}
        </View>

        {loading && !analytics ? <ActivityIndicator style={styles.loader} color={green} /> : null}
        {error ? (
          <View style={styles.errorCard}>
            <Text style={styles.errorText}>{error}</Text>
            <Pressable onPress={() => void refresh()}><Text style={styles.retry}>Try again</Text></Pressable>
          </View>
        ) : null}
        {analytics ? (
          <>
            <View style={styles.statGrid}>
              <StatCard icon="cash-outline" label="SALES REVENUE" value={formatINR(analytics.revenue)} loading={loading} />
              <StatCard icon="cart-outline" label="BILLS" value={String(analytics.salesCount)} loading={loading} />
              <StatCard icon="basket-outline" label="UNITS SOLD" value={String(analytics.unitsSold)} loading={loading} />
              <StatCard icon="cube-outline" label="STOCK ON HAND" value={String(analytics.currentStockUnits)} loading={loading} />
            </View>

            <View style={styles.section}>
              <View style={styles.sectionHeader}>
                <View><Text style={styles.sectionTitle}>Best-selling products</Text><Text style={styles.sectionHint}>Ranked by units sold</Text></View>
                <Ionicons name="trending-up-outline" size={21} color="#8E9B77" />
              </View>
              {analytics.topProducts.length ? analytics.topProducts.map((product, index) => (
                <View key={product.name} style={styles.productRow}>
                  <Text style={styles.rank}>{index + 1}</Text>
                  <View style={styles.productCopy}>
                    <View style={styles.productHeading}>
                      <Text style={styles.productName} numberOfLines={1}>{product.name}</Text>
                      <Text style={styles.productMetric}>{product.unitsSold} sold</Text>
                    </View>
                    <View style={styles.barTrack}><View style={[styles.barFill, { width: `${Math.max(5, (product.unitsSold / maxUnitsSold) * 100)}%` }]} /></View>
                    <Text style={styles.productRevenue}>{formatINR(product.revenue)} revenue</Text>
                  </View>
                </View>
              )) : <Text style={styles.empty}>No completed sales in this period yet.</Text>}
            </View>

            <View style={styles.section}>
              <View style={styles.sectionHeader}>
                <View><Text style={styles.sectionTitle}>Low stock</Text><Text style={styles.sectionHint}>{analytics.lowStockCount} product{analytics.lowStockCount === 1 ? '' : 's'} at or below {analytics.lowStockThreshold} units{analytics.lowStockCount > 10 ? ' · showing first 10' : ''}</Text></View>
                <Ionicons name="alert-circle-outline" size={21} color="#B27B43" />
              </View>
              {analytics.lowStockProducts.length ? analytics.lowStockProducts.map((product) => (
                <View key={product.name} style={styles.stockRow}>
                  <View style={styles.stockIcon}><Ionicons name="cube-outline" size={17} color="#8B7147" /></View>
                  <Text style={styles.stockName} numberOfLines={1}>{product.name}</Text>
                  <Text style={styles.stockCount}>{product.quantity} left</Text>
                </View>
              )) : <Text style={styles.empty}>No products are below the low-stock threshold.</Text>}
            </View>
            <Text style={styles.note}>Sales tracking starts with checkouts after the analytics update. Previous scan history does not include bill prices and quantities.</Text>
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

function StatCard({ icon, label, value, loading }: { icon: keyof typeof Ionicons.glyphMap; label: string; value: string; loading: boolean }) {
  return (
    <View style={styles.statCard}>
      <View style={styles.statIcon}><Ionicons name={icon} size={18} color={green} /></View>
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={styles.statValue} numberOfLines={1} adjustsFontSizeToFit>{loading ? 'Updating…' : value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F7F6F0' },
  content: { padding: 20, paddingBottom: 36 },
  eyebrow: { color: '#76906D', fontWeight: '700', fontSize: 10, letterSpacing: 1.4, marginTop: 8 },
  title: { color: '#26372C', fontWeight: '800', fontSize: 28, marginTop: 5 },
  subtitle: { color: '#7C867D', fontSize: 12, marginTop: 6 },
  periodRow: { flexDirection: 'row', gap: 7, marginTop: 18, marginBottom: 14 },
  periodButton: { flex: 1, minHeight: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: '#E9EEE5' },
  periodSelected: { backgroundColor: green },
  periodText: { color: '#68756B', fontSize: 11, fontWeight: '700' },
  periodTextSelected: { color: '#FFF' },
  loader: { marginVertical: 28 },
  errorCard: { padding: 14, borderRadius: 14, backgroundColor: '#F2EDE2' },
  errorText: { color: '#756747', fontSize: 12, lineHeight: 17 },
  retry: { color: green, fontSize: 12, fontWeight: '700', marginTop: 8 },
  statGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  statCard: { width: '48%', flexGrow: 1, minHeight: 122, padding: 13, borderRadius: 16, backgroundColor: '#FFF', borderWidth: 1, borderColor: '#E8E9E1' },
  statIcon: { width: 31, height: 31, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: '#E9EEE5' },
  statLabel: { color: '#858E85', fontSize: 9, fontWeight: '800', letterSpacing: 0.8, marginTop: 9 },
  statValue: { color: '#26372C', fontSize: 19, fontWeight: '800', marginTop: 4 },
  section: { backgroundColor: '#FFF', borderRadius: 17, paddingHorizontal: 15, paddingVertical: 14, borderWidth: 1, borderColor: '#E8E9E1', marginTop: 14 },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 9 },
  sectionTitle: { color: '#304136', fontSize: 15, fontWeight: '800' },
  sectionHint: { color: '#858D86', fontSize: 10, marginTop: 3 },
  productRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 11, borderTopWidth: 1, borderTopColor: '#F0F1EC' },
  rank: { color: '#8E9B77', fontSize: 14, fontWeight: '800', width: 18, textAlign: 'center' },
  productCopy: { flex: 1 },
  productHeading: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  productName: { flex: 1, color: '#334238', fontSize: 12, fontWeight: '700' },
  productMetric: { color: '#55695B', fontSize: 10, fontWeight: '700' },
  barTrack: { height: 5, borderRadius: 5, backgroundColor: '#E9EEE5', marginTop: 7, overflow: 'hidden' },
  barFill: { height: '100%', backgroundColor: '#79A274', borderRadius: 5 },
  productRevenue: { color: '#858E85', fontSize: 10, marginTop: 5 },
  empty: { color: '#858E85', fontSize: 11, lineHeight: 16, paddingVertical: 12 },
  stockRow: { minHeight: 43, flexDirection: 'row', alignItems: 'center', gap: 9, borderTopWidth: 1, borderTopColor: '#F0F1EC' },
  stockIcon: { width: 28, height: 28, borderRadius: 9, backgroundColor: '#F4EEE4', alignItems: 'center', justifyContent: 'center' },
  stockName: { flex: 1, color: '#334238', fontSize: 11, fontWeight: '600' },
  stockCount: { color: '#9B6F3C', fontSize: 10, fontWeight: '800' },
  note: { color: '#929A93', fontSize: 10, lineHeight: 15, textAlign: 'center', marginTop: 14, paddingHorizontal: 6 },
});
