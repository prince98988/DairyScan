import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import BuildBillScreen from '@/components/BuildBill';
import { getInventory, InventoryItem, setInventoryQuantity } from '@/lib/api';
import { useAuth } from '@/lib/auth';

const green = '#245B45';

export default function InventoryScreen() {
  const [query, setQuery] = useState('');
  const [products, setProducts] = useState<InventoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { signOut } = useAuth();

  const refresh = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const result = await getInventory();
      setProducts(result.products);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not load inventory.');
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { void refresh(); }, [refresh]));

  const filteredProducts = useMemo(() => products.filter((item) => `${item.name} ${item.brand} ${item.barcode}`.toLowerCase().includes(query.trim().toLowerCase())), [products, query]);

  const changeQuantity = async (item: InventoryItem, delta: number) => {
    setBusy(true);
    setError('');
    try {
      await setInventoryQuantity(item.barcode, item.quantity + delta);
      await refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not update quantity.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView edges={['top']} style={styles.safe}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.header}>
          <View style={styles.brandMark}><Ionicons name="leaf" size={19} color="#FFF" /></View>
          <Text style={styles.brand}>Dairy<Text style={styles.brandAccent}>Scan</Text></Text>
          <Pressable accessibilityLabel="Open scan history" onPress={() => router.push('/history')} style={styles.profileButton}>
            <Ionicons name="time-outline" size={21} color={green} />
          </Pressable>
          <Pressable accessibilityLabel="Sign out" onPress={() => void signOut()} style={[styles.profileButton, styles.logoutButton]}><Ionicons name="log-out-outline" size={20} color={green} /></Pressable>
        </View>

        <Pressable style={styles.addInventoryAction} onPress={() => router.push('/add-item')}>
          <Ionicons name="add-circle-outline" size={19} color={green} />
          <Text style={styles.addInventoryText}>Add inventory</Text>
          <Ionicons name="arrow-forward" size={17} color={green} />
        </Pressable>

        {error ? <View style={styles.notice}><Ionicons name="alert-circle-outline" size={20} color="#9B7443" /><Text style={styles.noticeText}>{error}</Text><Pressable accessibilityRole="button" onPress={() => void refresh()}><Text style={styles.retryText}>Try again</Text></Pressable></View> : null}

        <View style={styles.sectionHeading}>
          <View><Text style={styles.sectionTitle}>My products</Text><Text style={styles.sectionHint}>{products.length} product types in your stock</Text></View>
          <Ionicons name="cube-outline" size={20} color="#8E9B77" />
        </View>
        <View style={styles.searchBox}>
          <Ionicons name="search-outline" size={19} color="#899189" />
          <TextInput value={query} onChangeText={setQuery} placeholder="Search your stock" placeholderTextColor="#9AA19A" style={styles.searchInput} returnKeyType="search" />
          {query.length > 0 && <Pressable onPress={() => setQuery('')}><Ionicons name="close-circle" size={18} color="#9AA19A" /></Pressable>}
        </View>

        {loading ? <ActivityIndicator style={styles.loader} color={green} /> : error && products.length === 0 ? null : filteredProducts.length === 0 ? (
          <View style={styles.empty}><View style={styles.emptyIcon}><Ionicons name="basket-outline" size={24} color={green} /></View><Text style={styles.emptyTitle}>{query ? 'No matching products' : 'Your inventory is empty'}</Text><Text style={styles.emptyText}>{query ? 'Try another name or barcode.' : 'Tap Add inventory to scan or enter a product barcode.'}</Text></View>
        ) : (
          <View style={styles.productList}>{filteredProducts.map((product) => (
            <View key={product.barcode} style={styles.productRow}>
              <Pressable style={styles.productThumb} onPress={() => router.push(`/product/${product.barcode}`)}><Ionicons name="water-outline" size={23} color={green} /></Pressable>
              <Pressable style={styles.productInfo} onPress={() => router.push(`/product/${product.barcode}`)}><Text style={styles.productName}>{product.name}</Text><Text style={styles.productBrand}>{product.brand} · {product.category}</Text><Text style={styles.barcodeText}>{product.barcode}</Text></Pressable>
              <View style={styles.quantityControl}><Pressable accessibilityLabel={`Remove one ${product.name}`} disabled={busy} style={styles.quantityButton} onPress={() => void changeQuantity(product, -1)}><Ionicons name="remove" size={17} color={green} /></Pressable><Text style={styles.quantity}>{product.quantity}</Text><Pressable accessibilityLabel={`Add one ${product.name}`} disabled={busy} style={styles.quantityButton} onPress={() => void changeQuantity(product, 1)}><Ionicons name="add" size={17} color={green} /></Pressable></View>
            </View>
          ))}</View>
        )}
        <View style={styles.footer}><Ionicons name="lock-closed-outline" size={15} color="#8A9B82" /><Text style={styles.footerText}>Your inventory belongs to your account.</Text></View>
        <BuildBillScreen embedded />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F7F6F0' }, content: { paddingHorizontal: 22, paddingBottom: 28 },
  header: { flexDirection: 'row', alignItems: 'center', marginTop: 8, marginBottom: 30 }, brandMark: { width: 31, height: 31, borderRadius: 11, backgroundColor: green, alignItems: 'center', justifyContent: 'center', marginRight: 9 },
  brand: { fontSize: 18, fontWeight: '800', letterSpacing: -0.5, color: '#27362B' }, brandAccent: { color: green }, profileButton: { marginLeft: 'auto', width: 40, height: 40, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: '#E9EEE5' },
  sectionHeading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 26, marginBottom: 12 }, sectionTitle: { fontSize: 18, color: '#29382E', fontWeight: '700' }, sectionHint: { marginTop: 4, color: '#858D86', fontSize: 12 }, searchBox: { height: 51, borderRadius: 15, borderWidth: 1, borderColor: '#E6E8E0', backgroundColor: '#FFF', flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14 }, searchInput: { flex: 1, marginLeft: 9, color: '#27362B', fontSize: 14 },
  addInventoryAction: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 46, borderRadius: 14, borderWidth: 1, borderColor: '#DDE4D9', backgroundColor: '#FFF', marginBottom: 18 }, addInventoryText: { color: green, fontSize: 14, fontWeight: '700' },
  loader: { marginTop: 34 }, notice: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 16, backgroundColor: '#F2EDE2', borderRadius: 15, padding: 13 }, noticeText: { flex: 1, color: '#756747', fontSize: 12, lineHeight: 18 }, retryText: { color: green, fontSize: 12, fontWeight: '700' }, empty: { alignItems: 'center', paddingVertical: 28, paddingHorizontal: 20 }, emptyIcon: { width: 46, height: 46, borderRadius: 16, backgroundColor: '#E8EEE4', alignItems: 'center', justifyContent: 'center' }, emptyTitle: { marginTop: 11, fontSize: 14, fontWeight: '700', color: '#34463A' }, emptyText: { marginTop: 5, color: '#858E85', textAlign: 'center', fontSize: 12, lineHeight: 18 },
  productList: { marginTop: 10 }, productRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#E9EAE4' }, productThumb: { width: 44, height: 44, borderRadius: 14, backgroundColor: '#E7EEE3', alignItems: 'center', justifyContent: 'center' }, productInfo: { flex: 1, marginLeft: 12 }, productName: { color: '#2B3B30', fontSize: 14, fontWeight: '700' }, productBrand: { color: '#858E85', fontSize: 11, marginTop: 4 }, barcodeText: { color: '#A0A79F', fontSize: 9, marginTop: 4, letterSpacing: 0.4 }, quantityControl: { flexDirection: 'row', alignItems: 'center', gap: 7 }, quantityButton: { width: 30, height: 30, borderRadius: 10, backgroundColor: '#E8EEE4', alignItems: 'center', justifyContent: 'center' }, quantity: { minWidth: 20, color: '#304235', fontSize: 14, textAlign: 'center', fontWeight: '800' }, footer: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6, marginTop: 22 }, footerText: { color: '#98A097', fontSize: 10 }, logoutButton: { marginLeft: 8 },
});
