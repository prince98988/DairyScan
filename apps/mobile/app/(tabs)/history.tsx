import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getScanHistory, ScanRecord } from '@/lib/api';

const green = '#245B45';

export default function HistoryScreen() {
  const [scans, setScans] = useState<ScanRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const result = await getScanHistory();
      setScans(result.scans);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not load scan history.');
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { void refresh(); }, [refresh]));

  return (
    <SafeAreaView edges={['top']}>
      <View style={styles.safe}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.topline}><View><Text style={styles.eyebrow}>YOUR DAIRY JOURNAL</Text><Text style={styles.title}>My scans</Text></View><View style={styles.count}><Text style={styles.countText}>{scans.length}</Text></View></View>
        <Text style={styles.subtitle}>Recently scanned products, all in one place.</Text>
        {loading ? <ActivityIndicator style={styles.loader} color={green} /> : error ? (
          <View style={styles.empty}><Ionicons name="cloud-offline-outline" size={27} color="#9B7443" /><Text style={styles.emptyTitle}>Couldn’t load your scans</Text><Text style={styles.emptyText}>{error}</Text><Pressable onPress={() => void refresh()} style={styles.retry}><Text style={styles.retryText}>Try again</Text></Pressable></View>
        ) : scans.length === 0 ? (
          <View style={styles.empty}><View style={styles.emptyIcon}><Ionicons name="scan-outline" size={25} color={green} /></View><Text style={styles.emptyTitle}>Your story starts here</Text><Text style={styles.emptyText}>Scan a dairy barcode and it’ll show up here for next time.</Text><Pressable onPress={() => router.push('/scanner')} style={styles.scanButton}><Ionicons name="scan-outline" size={17} color="#FFF" /><Text style={styles.scanButtonText}>Scan a product</Text></Pressable></View>
        ) : (
          <View style={styles.list}>{scans.map((scan) => (
            <Pressable key={scan.id} style={styles.row} onPress={() => router.push(`/product/${scan.barcode}`)}>
              <View style={styles.thumb}><Ionicons name="water-outline" size={22} color={green} /></View>
              <View style={styles.info}><Text style={styles.name}>{scan.product?.name ?? 'Unknown product'}</Text><Text style={styles.detail}>{scan.product?.brand ?? `Barcode ${scan.barcode}`}</Text><Text style={styles.date}>{new Date(scan.scannedAt).toLocaleString()}</Text></View>
              <Ionicons name="chevron-forward" size={18} color="#A2AAA0" />
            </Pressable>
          ))}</View>
        )}
      </ScrollView>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F7F6F0' }, content: { padding: 22, flexGrow: 1 }, topline: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 16 }, eyebrow: { color: '#76906D', fontWeight: '700', fontSize: 10, letterSpacing: 1.4 }, title: { color: '#26372C', fontWeight: '800', letterSpacing: -1, fontSize: 32, marginTop: 7 }, count: { width: 42, height: 42, borderRadius: 15, backgroundColor: '#E7EEE3', alignItems: 'center', justifyContent: 'center' }, countText: { color: green, fontSize: 15, fontWeight: '800' }, subtitle: { color: '#7C867D', fontSize: 13, marginTop: 8, marginBottom: 20 }, loader: { marginTop: 48 }, list: { marginTop: 6 }, row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 15, borderBottomWidth: 1, borderBottomColor: '#E7E9E1' }, thumb: { width: 48, height: 48, borderRadius: 16, backgroundColor: '#E7EEE3', alignItems: 'center', justifyContent: 'center' }, info: { flex: 1, marginLeft: 13 }, name: { color: '#29382E', fontSize: 14, fontWeight: '700' }, detail: { color: '#7D887E', fontSize: 12, marginTop: 4 }, date: { color: '#A0A79F', fontSize: 10, marginTop: 5 }, empty: { alignItems: 'center', paddingHorizontal: 24, paddingVertical: 48 }, emptyIcon: { width: 52, height: 52, borderRadius: 18, backgroundColor: '#E7EEE3', alignItems: 'center', justifyContent: 'center' }, emptyTitle: { marginTop: 14, color: '#304235', fontWeight: '700', fontSize: 16 }, emptyText: { marginTop: 7, color: '#838D84', textAlign: 'center', fontSize: 12, lineHeight: 18 }, scanButton: { backgroundColor: green, borderRadius: 14, paddingVertical: 12, paddingHorizontal: 18, flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 19 }, scanButtonText: { color: '#FFF', fontSize: 13, fontWeight: '700' }, retry: { marginTop: 15, padding: 10 }, retryText: { color: green, fontSize: 13, fontWeight: '700' },
});
