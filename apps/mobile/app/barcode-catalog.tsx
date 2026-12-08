import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { deleteBarcodeCatalogEntry, getBarcodeCatalog, importBarcodeWorkbook, saveBarcodeCatalogEntry, updateBarcodeCatalogEntry, type BarcodeCatalogEntry } from '@/lib/api';
import { refreshLocalBarcodeCatalog } from '@/lib/barcode-catalog';
import { useAuth } from '@/lib/auth';

const green = '#245B45';

export default function BarcodeCatalogScreen() {
  const { isAdmin } = useAuth();
  const [barcode, setBarcode] = useState('');
  const [name, setName] = useState('');
  const [query, setQuery] = useState('');
  const [editingBarcode, setEditingBarcode] = useState<string | null>(null);
  const [editingBarcodeValue, setEditingBarcodeValue] = useState('');
  const [editingName, setEditingName] = useState('');
  const [entries, setEntries] = useState<BarcodeCatalogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const result = await getBarcodeCatalog();
      setEntries(result.entries);
      await refreshLocalBarcodeCatalog();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not load the barcode list.');
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { void refresh(); }, [refresh]));

  const filteredEntries = useMemo(() => entries
    .filter((entry) => `${entry.name} ${entry.barcode}`.toLowerCase().includes(query.trim().toLowerCase()))
    .slice(0, 100), [entries, query]);

  const addEntry = async () => {
    const cleanBarcode = barcode.trim();
    const cleanName = name.trim();
    if (cleanBarcode.length < 4 || cleanBarcode.length > 64 || !cleanName || cleanName.length > 160) {
      setError('Enter a barcode from 4 to 64 characters and a product name up to 160 characters.');
      return;
    }
    setBusy(true);
    setError('');
    setStatus('');
    try {
      await saveBarcodeCatalogEntry({ barcode: cleanBarcode, name: cleanName });
      setBarcode('');
      setName('');
      setStatus('Barcode saved to the shared list.');
      await refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not save the barcode.');
    } finally {
      setBusy(false);
    }
  };

  const pickWorkbook = async () => {
    setError('');
    setStatus('');
    try {
      const picked = await DocumentPicker.getDocumentAsync({
        type: '*/*',
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (picked.canceled) return;
      const file = picked.assets[0];
      if (!/\.(xlsx|xls|xlsm|xlsb)$/i.test(file.name)) {
        throw new Error('Choose an Excel workbook (.xlsx, .xls, .xlsm, or .xlsb).');
      }
      setBusy(true);
      const result = await importBarcodeWorkbook({ uri: file.uri, name: file.name, mimeType: file.mimeType });
      setStatus(`${result.saved.toLocaleString()} barcode${result.saved === 1 ? '' : 's'} imported or updated.`);
      await refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not import that workbook.');
    } finally {
      setBusy(false);
    }
  };

  const startEdit = (entry: BarcodeCatalogEntry) => {
    setEditingBarcode(entry.barcode);
    setEditingBarcodeValue(entry.barcode);
    setEditingName(entry.name);
    setError('');
    setStatus('');
  };

  const cancelEdit = () => {
    setEditingBarcode(null);
    setEditingBarcodeValue('');
    setEditingName('');
  };

  const saveEdit = async () => {
    const currentBarcode = editingBarcode;
    const cleanBarcode = editingBarcodeValue.trim();
    const cleanName = editingName.trim();
    if (!currentBarcode) return;
    if (cleanBarcode.length < 4 || cleanBarcode.length > 64 || !cleanName || cleanName.length > 160) {
      setError('Enter a barcode from 4 to 64 characters and a product name up to 160 characters.');
      return;
    }
    setBusy(true);
    setError('');
    setStatus('');
    try {
      await updateBarcodeCatalogEntry(currentBarcode, { barcode: cleanBarcode, name: cleanName });
      cancelEdit();
      setStatus('Barcode updated.');
      await refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not update the barcode.');
    } finally {
      setBusy(false);
    }
  };

  const removeEntry = (entry: BarcodeCatalogEntry) => {
    Alert.alert('Delete barcode?', `Remove ${entry.name} (${entry.barcode}) from the shared list?`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => { void (async () => {
        setBusy(true);
        setError('');
        setStatus('');
        try {
          await deleteBarcodeCatalogEntry(entry.barcode);
          if (editingBarcode === entry.barcode) cancelEdit();
          setStatus('Barcode removed from the shared list.');
          await refresh();
        } catch (caught) {
          setError(caught instanceof Error ? caught.message : 'Could not delete the barcode.');
        } finally {
          setBusy(false);
        }
      })(); } },
    ]);
  };

  if (!isAdmin) {
    return <SafeAreaView style={styles.safe}><View style={styles.accessDenied}><Text style={styles.title}>Admin access required</Text></View></SafeAreaView>;
  }

  return (
    <SafeAreaView edges={['top']} style={styles.safe}>
      <View style={styles.header}>
        <Pressable accessibilityLabel="Back to administration" style={styles.backButton} onPress={() => router.back()}><Ionicons name="arrow-back" size={21} color={green} /></Pressable>
        <View style={styles.headerCopy}><Text style={styles.title}>Barcode names</Text><Text style={styles.subtitle}>Shared product names for every shopkeeper</Text></View>
      </View>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Add one barcode</Text>
          <Text style={styles.hint}>If a barcode already exists, saving updates its product name.</Text>
          <Text style={styles.label}>BARCODE</Text>
          <TextInput value={barcode} onChangeText={setBarcode} placeholder="Scan or enter barcode" placeholderTextColor="#9AA19A" style={styles.input} maxLength={64} />
          <Text style={styles.label}>PRODUCT NAME</Text>
          <TextInput value={name} onChangeText={setName} placeholder="Product name" placeholderTextColor="#9AA19A" style={styles.input} maxLength={160} />
          <Pressable disabled={busy} onPress={() => void addEntry()} style={[styles.primaryButton, busy && styles.disabled]}>
            {busy ? <ActivityIndicator color="#FFF" /> : <><Ionicons name="add" size={19} color="#FFF" /><Text style={styles.primaryText}>Save barcode</Text></>}
          </Pressable>
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Import Excel list</Text>
          <Text style={styles.hint}>Choose an Excel workbook (.xlsx, .xls, .xlsm, or .xlsb) up to 4 MB. The first worksheet is read; column A is barcode and column B is product name. The “Barcode” and “Product Name” header row in your sheet is supported. Imports can contain up to 20,000 rows.</Text>
          <Pressable disabled={busy} onPress={() => void pickWorkbook()} style={[styles.uploadButton, busy && styles.disabled]}>
            <Ionicons name="document-attach-outline" size={19} color={green} />
            <Text style={styles.uploadText}>Choose Excel workbook</Text>
          </Pressable>
        </View>

        {error ? <View style={styles.notice}><Ionicons name="alert-circle-outline" size={19} color="#9B7443" /><Text style={styles.noticeText}>{error}</Text></View> : null}
        {status ? <View style={styles.success}><Ionicons name="checkmark-circle-outline" size={19} color={green} /><Text style={styles.successText}>{status}</Text></View> : null}

        <View style={styles.listHeading}>
          <View><Text style={styles.sectionTitle}>Shared list</Text><Text style={styles.hint}>{entries.length.toLocaleString()} barcode{entries.length === 1 ? '' : 's'} available</Text></View>
          <Pressable accessibilityLabel="Refresh barcode list" onPress={() => void refresh()}><Ionicons name="refresh-outline" size={20} color={green} /></Pressable>
        </View>
        <View style={styles.searchBox}><Ionicons name="search-outline" size={18} color="#899189" /><TextInput value={query} onChangeText={setQuery} placeholder="Search by name or barcode" placeholderTextColor="#9AA19A" style={styles.searchInput} /></View>
        {loading ? <ActivityIndicator style={styles.loader} color={green} /> : filteredEntries.length === 0 ? <Text style={styles.empty}>{entries.length ? 'No matching barcode names.' : 'The shared barcode list is empty.'}</Text> : (
          <View style={styles.entryList}>
            {filteredEntries.map((entry) => <View key={entry.barcode} style={styles.entryRow}>
              {editingBarcode === entry.barcode ? (
                <View style={styles.editForm}>
                  <TextInput value={editingBarcodeValue} onChangeText={setEditingBarcodeValue} accessibilityLabel="Edit barcode" placeholder="Barcode" placeholderTextColor="#9AA19A" style={styles.editInput} maxLength={64} />
                  <TextInput value={editingName} onChangeText={setEditingName} accessibilityLabel="Edit product name" placeholder="Product name" placeholderTextColor="#9AA19A" style={styles.editInput} maxLength={160} />
                  <View style={styles.editActions}>
                    <Pressable disabled={busy} onPress={cancelEdit} style={styles.cancelEditButton}><Text style={styles.cancelEditText}>Cancel</Text></Pressable>
                    <Pressable disabled={busy} onPress={() => void saveEdit()} style={styles.saveEditButton}><Text style={styles.saveEditText}>Save</Text></Pressable>
                  </View>
                </View>
              ) : (
                <>
                  <View style={styles.entryCopy}><Text style={styles.entryName}>{entry.name}</Text><Text style={styles.entryBarcode}>{entry.barcode}</Text></View>
                  <Pressable accessibilityLabel={`Edit ${entry.name}`} disabled={busy} onPress={() => startEdit(entry)} style={styles.rowAction}><Ionicons name="create-outline" size={19} color={green} /></Pressable>
                  <Pressable accessibilityLabel={`Delete ${entry.name}`} disabled={busy} onPress={() => removeEntry(entry)} style={styles.rowAction}><Ionicons name="trash-outline" size={18} color="#A45745" /></Pressable>
                </>
              )}
            </View>)}
            {entries.filter((entry) => `${entry.name} ${entry.barcode}`.toLowerCase().includes(query.trim().toLowerCase())).length > 100 ? <Text style={styles.hint}>Showing the first 100 matches. Refine the search to see more.</Text> : null}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F7F6F0' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 18, paddingVertical: 10 },
  backButton: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: '#E9EEE5' },
  headerCopy: { flex: 1 },
  title: { color: '#26372C', fontWeight: '800', fontSize: 19 },
  subtitle: { color: '#788078', fontSize: 12, marginTop: 4 },
  content: { paddingHorizontal: 18, paddingTop: 8, paddingBottom: 34, gap: 14 },
  card: { backgroundColor: '#FFF', borderRadius: 17, padding: 16, borderWidth: 1, borderColor: '#E8E9E1' },
  sectionTitle: { color: '#29382E', fontSize: 16, fontWeight: '700' },
  hint: { color: '#858D86', fontSize: 11, lineHeight: 16, marginTop: 5 },
  label: { color: '#536255', fontSize: 11, fontWeight: '700', letterSpacing: 0.4, marginTop: 15, marginBottom: 7 },
  input: { height: 46, borderRadius: 13, borderWidth: 1, borderColor: '#E4E7DF', paddingHorizontal: 12, color: '#26372C', backgroundColor: '#FFF', fontSize: 14 },
  primaryButton: { minHeight: 47, borderRadius: 13, backgroundColor: green, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, marginTop: 15 },
  primaryText: { color: '#FFF', fontSize: 13, fontWeight: '700' },
  uploadButton: { minHeight: 46, borderRadius: 13, borderWidth: 1, borderColor: '#DDE4D9', backgroundColor: '#F8F9F5', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 13 },
  uploadText: { color: green, fontSize: 13, fontWeight: '700' },
  disabled: { opacity: 0.55 },
  notice: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 13, padding: 12, backgroundColor: '#F2EDE2' },
  noticeText: { flex: 1, color: '#756747', fontSize: 12, lineHeight: 17 },
  success: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 13, padding: 12, backgroundColor: '#E9EEE5' },
  successText: { flex: 1, color: green, fontSize: 12, lineHeight: 17, fontWeight: '600' },
  listHeading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 },
  searchBox: { minHeight: 45, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, borderWidth: 1, borderColor: '#E6E8E0', borderRadius: 13, backgroundColor: '#FFF' },
  searchInput: { flex: 1, color: '#27362B', fontSize: 13 },
  loader: { marginTop: 20 },
  empty: { color: '#858E85', fontSize: 12, textAlign: 'center', paddingVertical: 20 },
  entryList: { backgroundColor: '#FFF', borderRadius: 15, paddingHorizontal: 13, borderWidth: 1, borderColor: '#E8E9E1' },
  entryRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 11, borderBottomWidth: 1, borderBottomColor: '#ECEEE8' },
  entryCopy: { flex: 1 },
  rowAction: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center', borderRadius: 10, backgroundColor: '#F4F6F0' },
  editForm: { flex: 1, gap: 8 },
  editInput: { height: 40, borderRadius: 11, borderWidth: 1, borderColor: '#E4E7DF', paddingHorizontal: 10, color: '#26372C', backgroundColor: '#FFF', fontSize: 13 },
  editActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8 },
  cancelEditButton: { paddingHorizontal: 12, paddingVertical: 8 },
  cancelEditText: { color: '#718075', fontSize: 12, fontWeight: '600' },
  saveEditButton: { borderRadius: 10, backgroundColor: green, paddingHorizontal: 15, paddingVertical: 8 },
  saveEditText: { color: '#FFF', fontSize: 12, fontWeight: '700' },
  entryName: { color: '#29382E', fontSize: 13, fontWeight: '600' },
  entryBarcode: { color: '#899189', fontSize: 10, marginTop: 4, letterSpacing: 0.5 },
  accessDenied: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
