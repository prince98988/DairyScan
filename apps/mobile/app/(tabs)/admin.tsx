import { useCallback, useState } from 'react';
import { Alert, ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { createProduct, deleteProduct, Product, searchProducts, updateProduct } from '@/lib/api';

const green = '#245B45';

export default function AdminProductsScreen() {
  const [products, setProducts] = useState<Product[]>([]);
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<Product | null>(null);
  const [barcode, setBarcode] = useState('');
  const [name, setName] = useState('');
  const [brand, setBrand] = useState('');
  const [category, setCategory] = useState('Dairy');
  const [description, setDescription] = useState('');
  const [shelfLifeDays, setShelfLifeDays] = useState('');
  const [unitPrice, setUnitPrice] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    try {
      const result = await searchProducts(query);
      setProducts(result.products);
      setError('');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not load products');
    }
  }, [query]);

  useFocusEffect(useCallback(() => { void refresh(); }, [refresh]));

  const reset = () => {
    setEditing(null); setBarcode(''); setName(''); setBrand(''); setCategory('Dairy'); setDescription(''); setShelfLifeDays(''); setUnitPrice('');
  };

  const choose = (product: Product) => {
    setEditing(product); setBarcode(product.barcode); setName(product.name); setBrand(product.brand); setCategory(product.category); setDescription(product.description); setShelfLifeDays(product.shelfLifeDays?.toString() ?? ''); setUnitPrice(product.unitPrice?.toFixed(2) ?? '');
  };

  const save = async () => {
    if (!name.trim() || (!editing && (barcode.trim().length < 4 || barcode.trim().length > 64))) {
      setError('Name and a valid barcode are required.');
      return;
    }
    if (!/^\d{1,8}(\.\d{1,2})?$/.test(unitPrice.trim()) || Number(unitPrice) <= 0) {
      setError('Enter a valid unit price in INR (up to two decimal places).');
      return;
    }
    const shelfLife = shelfLifeDays.trim() ? Number(shelfLifeDays) : null;
    if (shelfLife !== null && (!Number.isInteger(shelfLife) || shelfLife < 1)) {
      setError('Shelf life must be a positive whole number.');
      return;
    }
    setBusy(true); setError('');
    try {
      const fields = { name: name.trim(), brand: brand.trim(), category: category.trim(), description: description.trim(), shelfLifeDays: shelfLife, unitPrice: Number(unitPrice) };
      if (editing) await updateProduct(editing.barcode, fields);
      else await createProduct({ barcode: barcode.trim(), ...fields });
      reset(); await refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not save product');
    } finally {
      setBusy(false);
    }
  };

  const remove = (product: Product) => {
    Alert.alert('Delete product', `Remove ${product.name} from the catalog?`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => { void (async () => { setBusy(true); try { await deleteProduct(product.barcode); await refresh(); } catch (caught) { setError(caught instanceof Error ? caught.message : 'Could not delete product'); } finally { setBusy(false); } })(); } },
    ]);
  };

  return (
    <SafeAreaView edges={['top']}><View style={styles.safe}><ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Text style={styles.eyebrow}>ADMIN CONTROL</Text><Text style={styles.title}>Product catalog</Text><Text style={styles.subtitle}>Add, update, or delete dairy products.</Text>
      <Pressable onPress={() => router.push('/users')} style={styles.manageUsers}><Ionicons name="people-outline" size={18} color={green} /><Text style={styles.manageUsersText}>Manage user accounts</Text><Ionicons name="arrow-forward" size={16} color={green} /></Pressable>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <View style={styles.form}>
        <Text style={styles.sectionTitle}>{editing ? 'Update product' : 'Add product'}</Text>
        <TextInput value={barcode} onChangeText={setBarcode} editable={!editing} placeholder="Barcode" placeholderTextColor="#9AA19A" style={styles.input} keyboardType="number-pad" />
        <TextInput value={name} onChangeText={setName} placeholder="Product name" placeholderTextColor="#9AA19A" style={styles.input} />
        <TextInput value={brand} onChangeText={setBrand} placeholder="Brand" placeholderTextColor="#9AA19A" style={styles.input} />
        <TextInput value={category} onChangeText={setCategory} placeholder="Category" placeholderTextColor="#9AA19A" style={styles.input} />
        <TextInput value={unitPrice} onChangeText={setUnitPrice} placeholder="Unit price in INR" placeholderTextColor="#9AA19A" style={styles.input} keyboardType="decimal-pad" />
        <TextInput value={shelfLifeDays} onChangeText={setShelfLifeDays} placeholder="Shelf life in days (optional)" placeholderTextColor="#9AA19A" style={styles.input} keyboardType="number-pad" />
        <TextInput value={description} onChangeText={setDescription} placeholder="Description" placeholderTextColor="#9AA19A" style={[styles.input, styles.description]} multiline />
        <View style={styles.formActions}><Pressable disabled={busy} onPress={() => void save()} style={styles.saveButton}>{busy ? <ActivityIndicator color="#FFF" /> : <Text style={styles.saveText}>{editing ? 'Save changes' : 'Add product'}</Text>}</Pressable>{editing ? <Pressable onPress={reset} style={styles.cancelButton}><Text style={styles.cancelText}>Cancel</Text></Pressable> : null}</View>
      </View>
      <View style={styles.search}><Ionicons name="search-outline" size={18} color="#899189" /><TextInput value={query} onChangeText={setQuery} onSubmitEditing={() => void refresh()} placeholder="Search catalog" placeholderTextColor="#9AA19A" style={styles.searchInput} /></View>
      {products.map((product) => <View key={product.barcode} style={styles.row}><View style={styles.rowCopy}><Text style={styles.productName}>{product.name}</Text><Text style={styles.productInfo}>{product.brand || 'No brand'} · {product.barcode} · {product.unitPrice == null ? 'Price required' : `₹${product.unitPrice.toFixed(2)}`}</Text></View><Pressable onPress={() => choose(product)} style={styles.iconButton}><Ionicons name="create-outline" size={19} color={green} /></Pressable><Pressable onPress={() => remove(product)} style={styles.iconButton}><Ionicons name="trash-outline" size={19} color="#A34E43" /></Pressable></View>)}
    </ScrollView></View></SafeAreaView>
  );
}

const styles = StyleSheet.create({ safe: { flex: 1, backgroundColor: '#F7F6F0' }, content: { padding: 22, paddingBottom: 40 }, eyebrow: { color: '#76906D', fontWeight: '700', fontSize: 10, letterSpacing: 1.4, marginTop: 10 }, title: { color: '#26372C', fontWeight: '800', fontSize: 30, marginTop: 6 }, subtitle: { color: '#7C867D', marginTop: 6, marginBottom: 18 }, manageUsers: { minHeight: 47, flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 13, borderRadius: 13, backgroundColor: '#E9EEE5', marginBottom: 15 }, manageUsersText: { flex: 1, color: green, fontSize: 13, fontWeight: '700' }, error: { color: '#A34E43', backgroundColor: '#F2EDE2', borderRadius: 12, padding: 12, marginBottom: 12 }, form: { backgroundColor: '#FFF', borderRadius: 18, padding: 15, borderWidth: 1, borderColor: '#E8E9E1' }, sectionTitle: { color: '#304136', fontSize: 15, fontWeight: '700', marginBottom: 12 }, input: { height: 48, borderWidth: 1, borderColor: '#E4E7DF', borderRadius: 12, paddingHorizontal: 12, marginBottom: 9, color: '#26372C', backgroundColor: '#FBFCF8' }, description: { height: 70, textAlignVertical: 'top', paddingTop: 12 }, formActions: { flexDirection: 'row', gap: 9, marginTop: 3 }, saveButton: { height: 48, flex: 1, backgroundColor: green, borderRadius: 12, alignItems: 'center', justifyContent: 'center' }, saveText: { color: '#FFF', fontWeight: '700' }, cancelButton: { height: 48, paddingHorizontal: 16, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: '#EDF0EA' }, cancelText: { color: '#657667', fontWeight: '700' }, search: { height: 50, marginTop: 18, marginBottom: 8, borderWidth: 1, borderColor: '#E4E7DF', borderRadius: 14, backgroundColor: '#FFF', flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12 }, searchInput: { flex: 1, marginLeft: 8, color: '#26372C' }, row: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: '#E7E9E1', paddingVertical: 13 }, rowCopy: { flex: 1 }, productName: { color: '#29382E', fontSize: 14, fontWeight: '700' }, productInfo: { color: '#858E85', fontSize: 11, marginTop: 4 }, iconButton: { width: 38, height: 38, borderRadius: 12, backgroundColor: '#E9EEE5', alignItems: 'center', justifyContent: 'center', marginLeft: 7 },
});
