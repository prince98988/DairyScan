import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { createProduct } from '@/lib/api';
import { loadLocalBarcodeCatalog } from '@/lib/barcode-catalog';

const green = '#245B45';

export default function AddInventoryScreen() {
  const [permission, requestPermission] = useCameraPermissions();
  const [barcode, setBarcode] = useState('');
  const [name, setName] = useState('');
  const [brand, setBrand] = useState('');
  const [category, setCategory] = useState('Dairy');
  const [shelfLifeDays, setShelfLifeDays] = useState('');
  const [unitPrice, setUnitPrice] = useState('');
  const [description, setDescription] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [scanning, setScanning] = useState(true);
  const [scanned, setScanned] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [catalogNames, setCatalogNames] = useState<Record<string, string>>({});
  const scannedRef = useRef(false);
  const catalogRef = useRef<Record<string, string>>({});

  useEffect(() => {
    void loadLocalBarcodeCatalog().then((catalog) => {
      catalogRef.current = catalog;
      setCatalogNames(catalog);
      const cachedName = catalog[barcode.trim()];
      if (cachedName) setName((current) => current || cachedName);
    });
  }, []);

  const onBarcodeScanned = ({ data }: BarcodeScanningResult) => {
    if (scannedRef.current) return;
    scannedRef.current = true;
    setBarcode(data);
    setName(catalogRef.current[data.trim()] ?? '');
    setScanned(true);
    setScanning(false);
    setError('');
  };

  const rescan = () => {
    scannedRef.current = false;
    setBarcode('');
    setScanned(false);
    setScanning(true);
    setError('');
  };

  const addItem = async () => {
    const cleanBarcode = barcode.trim();
    if (cleanBarcode.length < 4 || cleanBarcode.length > 64) {
      setError('Scan or enter a valid product barcode (4–64 characters).');
      return;
    }
    if (!name.trim() || name.trim().length > 160) {
      setError('Enter a product name up to 160 characters.');
      return;
    }
    if (!category.trim() || category.trim().length > 80 || brand.trim().length > 120 || description.trim().length > 500) {
      setError('Check the category, brand, and description lengths.');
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
    const amount = Number(quantity);
    if (!Number.isInteger(amount) || amount < 1 || amount > 100000) {
      setError('Enter a starting quantity from 1 to 100000.');
      return;
    }

    setBusy(true);
    setError('');
    try {
      await createProduct({
        barcode: cleanBarcode,
        name: name.trim(),
        brand: brand.trim(),
        category: category.trim(),
        description: description.trim(),
        shelfLifeDays: shelfLife,
        unitPrice: Number(unitPrice),
        quantity: amount,
      });
      router.back();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not create that inventory item.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <Pressable accessibilityLabel="Go back" style={styles.backButton} onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={21} color={green} />
        </Pressable>
        <View>
          <Text style={styles.title}>Add inventory</Text>
          <Text style={styles.subtitle}>Create a product for your shop</Text>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.sectionHeading}>
          <View><Text style={styles.sectionTitle}>Scan product</Text><Text style={styles.hint}>Point the camera at a barcode</Text></View>
          {scanned ? <Pressable onPress={rescan}><Text style={styles.rescanText}>Scan again</Text></Pressable> : null}
        </View>
        <View style={styles.cameraShell}>
          {permission?.granted ? (
            <>
              <CameraView
                style={StyleSheet.absoluteFill}
                facing="back"
                barcodeScannerSettings={{ barcodeTypes: ['ean13', 'ean8', 'upc_a', 'upc_e', 'code128'] }}
                onBarcodeScanned={scanning ? onBarcodeScanned : undefined}
              />
              <View style={styles.cameraOverlay} pointerEvents="none">
                <View style={styles.frame}>
                  <View style={[styles.corner, styles.topLeft]} />
                  <View style={[styles.corner, styles.topRight]} />
                  <View style={[styles.corner, styles.bottomLeft]} />
                  <View style={[styles.corner, styles.bottomRight]} />
                </View>
                <Text style={styles.cameraHint}>{scanned ? 'Barcode scanned' : 'Place barcode inside the frame'}</Text>
              </View>
            </>
          ) : (
            <View style={styles.cameraUnavailable}>
              <Ionicons name="camera-outline" size={28} color="#D5EDBA" />
              <Text style={styles.cameraUnavailableText}>Allow camera access to scan a product.</Text>
              <Pressable style={styles.permissionButton} onPress={() => void requestPermission()}>
                <Text style={styles.permissionText}>Enable camera</Text>
              </Pressable>
            </View>
          )}
        </View>

        <Text style={styles.label}>Barcode</Text>
        <TextInput
          value={barcode}
          onChangeText={(value) => {
            setBarcode(value);
            setName(catalogRef.current[value.trim()] ?? '');
            setError('');
            const empty = value.length === 0;
            scannedRef.current = !empty;
            setScanned(!empty);
            setScanning(empty);
          }}
          placeholder="Enter barcode number"
          placeholderTextColor="#9AA19A"
          style={styles.input}
          keyboardType="number-pad"
          maxLength={64}
          returnKeyType="done"
        />
        <Text style={styles.label}>Product name</Text>
        <TextInput value={name} onChangeText={setName} placeholder="Product name" placeholderTextColor="#9AA19A" style={styles.input} maxLength={160} />
        <Text style={styles.catalogHint}>{catalogNames[barcode.trim()] ? 'Name filled from the shared barcode list. You can edit it.' : 'Barcode not in the shared list? Enter the product name manually.'}</Text>
        <Text style={styles.label}>Brand</Text>
        <TextInput value={brand} onChangeText={setBrand} placeholder="Brand (optional)" placeholderTextColor="#9AA19A" style={styles.input} maxLength={120} />
        <Text style={styles.label}>Category</Text>
        <TextInput value={category} onChangeText={setCategory} placeholder="Category" placeholderTextColor="#9AA19A" style={styles.input} maxLength={80} />
        <Text style={styles.label}>Unit price (INR)</Text>
        <TextInput value={unitPrice} onChangeText={setUnitPrice} placeholder="e.g. 50.00" placeholderTextColor="#9AA19A" style={styles.input} keyboardType="decimal-pad" maxLength={11} />
        <Text style={styles.label}>Shelf life in days</Text>
        <TextInput value={shelfLifeDays} onChangeText={setShelfLifeDays} placeholder="Optional" placeholderTextColor="#9AA19A" style={styles.input} keyboardType="number-pad" maxLength={5} />
        <Text style={styles.label}>Starting quantity</Text>
        <TextInput
          value={quantity}
          onChangeText={setQuantity}
          accessibilityLabel="Starting inventory quantity"
          placeholder="0"
          placeholderTextColor="#9AA19A"
          style={[styles.input, styles.quantityInput]}
          keyboardType="number-pad"
          maxLength={6}
        />
        <Text style={styles.label}>Description</Text>
        <TextInput value={description} onChangeText={setDescription} placeholder="Optional details" placeholderTextColor="#9AA19A" style={[styles.input, styles.descriptionInput]} maxLength={500} multiline />

        {error ? (
          <View style={styles.notice}>
            <Ionicons name="alert-circle-outline" size={19} color="#9B7443" />
            <Text style={styles.noticeText}>{error}</Text>
          </View>
        ) : null}
        <Pressable disabled={busy} onPress={() => void addItem()} style={[styles.addButton, busy && styles.disabled]}>
          {busy ? <ActivityIndicator color="#FFF" /> : <><Ionicons name="add" size={21} color="#FFF" /><Text style={styles.addButtonText}>Create my product</Text></>}
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F7F6F0' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 13, paddingHorizontal: 18, paddingVertical: 12 },
  backButton: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: '#E9EEE5' },
  title: { color: '#26372C', fontWeight: '800', fontSize: 19 },
  subtitle: { color: '#788078', fontSize: 12, marginTop: 4 },
  content: { paddingHorizontal: 18, paddingTop: 9, paddingBottom: 28 },
  sectionHeading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  sectionTitle: { color: '#29382E', fontSize: 16, fontWeight: '700' },
  hint: { color: '#858D86', fontSize: 12, marginTop: 4 },
  rescanText: { color: green, fontSize: 12, fontWeight: '700' },
  cameraShell: { height: 250, overflow: 'hidden', borderRadius: 20, backgroundColor: '#111' },
  cameraOverlay: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.2)' },
  frame: { width: 245, height: 145 },
  corner: { position: 'absolute', width: 27, height: 27, borderColor: '#D5EDBA' },
  topLeft: { top: 0, left: 0, borderTopWidth: 4, borderLeftWidth: 4, borderTopLeftRadius: 10 },
  topRight: { top: 0, right: 0, borderTopWidth: 4, borderRightWidth: 4, borderTopRightRadius: 10 },
  bottomLeft: { bottom: 0, left: 0, borderBottomWidth: 4, borderLeftWidth: 4, borderBottomLeftRadius: 10 },
  bottomRight: { bottom: 0, right: 0, borderBottomWidth: 4, borderRightWidth: 4, borderBottomRightRadius: 10 },
  cameraHint: { color: '#FFF', fontSize: 13, fontWeight: '700', marginTop: 12, textShadowColor: '#000', textShadowRadius: 6 },
  cameraUnavailable: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 26, gap: 9, backgroundColor: '#1C2A21' },
  cameraUnavailableText: { color: '#FFF', textAlign: 'center', fontSize: 13 },
  permissionButton: { backgroundColor: '#A9C795', paddingVertical: 10, paddingHorizontal: 18, borderRadius: 12, marginTop: 3 },
  permissionText: { color: '#203528', fontWeight: '700', fontSize: 13 },
  label: { color: '#536255', fontSize: 12, fontWeight: '600', marginTop: 16, marginBottom: 7 },
  catalogHint: { color: '#858D86', fontSize: 11, lineHeight: 16, marginTop: 5 },
  input: { height: 50, borderRadius: 14, borderWidth: 1, borderColor: '#E4E7DF', paddingHorizontal: 14, color: '#26372C', backgroundColor: '#FFF', fontSize: 14 },
  quantityInput: { width: 120 },
  descriptionInput: { height: 75, textAlignVertical: 'top', paddingTop: 12 },
  notice: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 14, padding: 12, borderRadius: 13, backgroundColor: '#F2EDE2' },
  noticeText: { flex: 1, color: '#756747', fontSize: 12, lineHeight: 17 },
  addButton: { minHeight: 51, borderRadius: 15, backgroundColor: green, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, marginTop: 22 },
  addButtonText: { color: '#FFF', fontSize: 14, fontWeight: '700' },
  disabled: { opacity: 0.6 },
});
