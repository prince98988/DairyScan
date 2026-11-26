import { useState } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getInventory, getProduct, generateBill, type Bill, type Product } from '@/lib/api';

const green = '#245B45';
type SelectedProduct = Product & { stockQuantity: number };
type CartItem = SelectedProduct & { quantity: number; priceText: string; editingPrice: boolean };

const formatINR = (amount: number) => new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
}).format(amount);

function parseBillPrice(value: string) {
  const cleanValue = value.trim();
  if (!/^\d{1,8}(\.\d{1,2})?$/.test(cleanValue)) return null;
  const amount = Number(cleanValue);
  return Number.isFinite(amount) && amount >= 0 ? amount : null;
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character] ?? character);
}

function createBillHtml(bill: Bill) {
  const rows = bill.items.map((item) => `
    <tr>
      <td>${escapeHtml(item.name)}<small>${escapeHtml(item.barcode)}</small></td>
      <td>${item.quantity}</td>
      <td>${formatINR(item.unitPrice)}</td>
      <td>${formatINR(item.lineTotal)}</td>
    </tr>
  `).join('');

  return `<!doctype html>
    <html><head><meta name="viewport" content="width=device-width, initial-scale=1">
    <style>
      body { font-family: Arial, sans-serif; color: #26372c; padding: 24px; }
      h1 { margin: 0 0 6px; color: #245b45; } .date { color: #788078; margin-bottom: 24px; }
      table { width: 100%; border-collapse: collapse; } th, td { padding: 12px 8px; border-bottom: 1px solid #e5e9e2; text-align: left; }
      th { color: #68756b; font-size: 12px; } td { font-size: 14px; } small { display: block; color: #929a93; margin-top: 4px; }
      .total { text-align: right; font-size: 20px; font-weight: bold; margin-top: 22px; }
    </style></head>
    <body><h1>DairyScan Bill</h1><div class="date">${escapeHtml(new Date(bill.generatedAt).toLocaleString('en-IN'))}</div>
    <table><thead><tr><th>Product</th><th>Qty</th><th>Price</th><th>Amount</th></tr></thead><tbody>${rows}</tbody></table>
    <div class="total">Total: ${formatINR(bill.total)}</div></body></html>`;
}

export default function ScannerScreen() {
  const [permission, requestPermission] = useCameraPermissions();
  const [scanning, setScanning] = useState(true);
  const [busy, setBusy] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState<SelectedProduct | null>(null);
  const [quantity, setQuantity] = useState('1');
  const [selectedPrice, setSelectedPrice] = useState('');
  const [editingSelectedPrice, setEditingSelectedPrice] = useState(false);
  const [manualBarcode, setManualBarcode] = useState('');
  const [cart, setCart] = useState<CartItem[]>([]);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');

  const selectBarcode = async (value: string) => {
    const barcode = value.trim();
    if (!barcode || busy || selectedProduct) return;
    setScanning(false);
    setBusy(true);
    setError('');
    setStatus('');
    try {
      const [productResult, inventoryResult] = await Promise.all([getProduct(barcode), getInventory()]);
      const stock = inventoryResult.products.find((item) => item.barcode === barcode)?.quantity ?? 0;
      const alreadyStaged = cart.find((item) => item.barcode === barcode)?.quantity ?? 0;
      if (stock <= alreadyStaged) {
        throw new Error(stock === 0 ? 'This product has no stock in your inventory.' : 'All available stock for this product is already in the bill.');
      }
      setSelectedProduct({ ...productResult.product, stockQuantity: stock });
      setQuantity('1');
      setSelectedPrice(productResult.product.unitPrice?.toFixed(2) ?? '');
      setEditingSelectedPrice(productResult.product.unitPrice == null);
      setManualBarcode('');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not look up that product.');
      setScanning(true);
    } finally {
      setBusy(false);
    }
  };

  const onBarcodeScanned = ({ data }: BarcodeScanningResult) => {
    void selectBarcode(data);
  };

  const addSelectedToBill = () => {
    if (!selectedProduct) return;
    const amount = Number(quantity);
    if (!Number.isInteger(amount) || amount < 1 || amount > 100000) {
      setError('Enter a quantity from 1 to 100000.');
      return;
    }
    const priceText = selectedPrice.trim();
    const unitPrice = priceText ? parseBillPrice(priceText) : null;
    if (priceText && unitPrice == null) {
      setError('Enter a valid INR price with up to two decimal places.');
      return;
    }
    const alreadyStaged = cart.find((item) => item.barcode === selectedProduct.barcode)?.quantity ?? 0;
    if (alreadyStaged + amount > selectedProduct.stockQuantity) {
      setError(`Only ${Math.max(0, selectedProduct.stockQuantity - alreadyStaged)} more available.`);
      return;
    }
    setCart((current) => {
      const existing = current.find((item) => item.barcode === selectedProduct.barcode);
      if (existing) {
        return current.map((item) => item.barcode === selectedProduct.barcode ? { ...item, quantity: item.quantity + amount } : item);
      }
      return [...current, { ...selectedProduct, quantity: amount, priceText, editingPrice: unitPrice == null }];
    });
    setSelectedProduct(null);
    setQuantity('1');
    setSelectedPrice('');
    setEditingSelectedPrice(false);
    setError('');
    setScanning(true);
  };

  const changeCartQuantity = (item: CartItem, delta: number) => {
    const nextQuantity = item.quantity + delta;
    if (nextQuantity > item.stockQuantity) {
      setError(`Only ${item.stockQuantity} ${item.name} available in stock.`);
      return;
    }
    setError('');
    setCart((current) => nextQuantity <= 0
      ? current.filter((entry) => entry.barcode !== item.barcode)
      : current.map((entry) => entry.barcode === item.barcode ? { ...entry, quantity: nextQuantity } : entry));
  };

  const changeCartPrice = (barcode: string, priceText: string) => {
    setCart((current) => current.map((item) => item.barcode === barcode
      ? { ...item, priceText }
      : item));
  };

  const toggleCartPriceEditing = (barcode: string) => {
    setCart((current) => current.map((item) => item.barcode === barcode
      ? { ...item, editingPrice: !item.editingPrice }
      : item));
  };

  const generate = async () => {
    if (cart.length === 0 || cart.some((item) => parseBillPrice(item.priceText) == null) || busy) return;
    setBusy(true);
    setError('');
    setStatus('');
    try {
      const billItems = cart.map((item) => {
        const unitPrice = parseBillPrice(item.priceText);
        if (unitPrice == null) throw new Error('Enter a valid price for every bill item.');
        return {
          barcode: item.barcode,
          quantity: item.quantity,
          ...(unitPrice === item.unitPrice ? {} : { unitPrice }),
        };
      });
      const { bill } = await generateBill(billItems);
      setCart([]);
      setSelectedProduct(null);
      setScanning(false);
      try {
        const html = createBillHtml(bill);
        if (Platform.OS === 'web') {
          await Print.printAsync({ html });
        } else {
          const file = await Print.printToFileAsync({ html });
          if (!await Sharing.isAvailableAsync()) throw new Error(`PDF created at ${file.uri}, but sharing is not available on this device.`);
          await Sharing.shareAsync(file.uri, { mimeType: 'application/pdf', dialogTitle: 'Share DairyScan bill', UTI: 'com.adobe.pdf' });
        }
        setStatus('Bill generated and stock deducted.');
      } catch (caught) {
        setError(`Bill generated and stock deducted, but the PDF could not be opened: ${caught instanceof Error ? caught.message : 'Unknown PDF error'}`);
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not generate the bill.');
    } finally {
      setBusy(false);
    }
  };

  if (!permission) return <View style={styles.permissionLoading}><ActivityIndicator color={green} /></View>;

  const canGenerate = cart.length > 0 && cart.every((item) => parseBillPrice(item.priceText) != null);
  const hasUnpricedItems = cart.some((item) => parseBillPrice(item.priceText) == null);
  const stagedTotal = cart.reduce((total, item) => total + Math.round((parseBillPrice(item.priceText) ?? 0) * 100) * item.quantity, 0) / 100;

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <Pressable style={styles.headerButton} onPress={() => router.back()}><Ionicons name="close" size={22} color={green} /></Pressable>
        <View style={styles.headerCopy}><Text style={styles.headerTitle}>Build a bill</Text><Text style={styles.headerHint}>Stock is deducted when you generate it</Text></View>
        <View style={styles.headerButton} />
      </View>
      <View style={styles.cameraShell}>
        {permission.granted ? (
          <>
            <CameraView
              style={StyleSheet.absoluteFill}
              facing="back"
              barcodeScannerSettings={{ barcodeTypes: ['ean13', 'ean8', 'upc_a', 'upc_e', 'code128'] }}
              onBarcodeScanned={scanning && !selectedProduct && !busy ? onBarcodeScanned : undefined}
            />
            <View style={styles.cameraOverlay} pointerEvents="none">
              <View style={styles.frame}><View style={[styles.corner, styles.tl]} /><View style={[styles.corner, styles.tr]} /><View style={[styles.corner, styles.bl]} /><View style={[styles.corner, styles.br]} />{busy && <ActivityIndicator color="#FFF" size="large" />}</View>
              <Text style={styles.cameraInstruction}>{busy ? 'Looking up product…' : selectedProduct ? 'Set the quantity below' : 'Scan a product barcode'}</Text>
            </View>
          </>
        ) : (
          <View style={styles.cameraUnavailable}>
            <Ionicons name="camera-outline" size={29} color="#D5EDBA" />
            <Text style={styles.cameraInstruction}>Camera access is off. Enter a barcode below to continue.</Text>
            <Pressable style={styles.allowButton} onPress={() => void requestPermission()}><Text style={styles.allowText}>Enable camera</Text></Pressable>
          </View>
        )}
      </View>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.manualRow}>
          <TextInput value={manualBarcode} onChangeText={setManualBarcode} placeholder="Or enter a barcode" placeholderTextColor="#9AA19A" style={styles.barcodeInput} keyboardType="number-pad" maxLength={64} onSubmitEditing={() => void selectBarcode(manualBarcode)} />
          <Pressable disabled={busy || selectedProduct !== null} onPress={() => void selectBarcode(manualBarcode)} style={styles.manualButton}><Ionicons name="arrow-forward" size={20} color="#FFF" /></Pressable>
        </View>

        {selectedProduct ? (
          <View style={styles.selectedCard}>
            <View style={styles.selectedCopy}>
              <Text style={styles.productName}>{selectedProduct.name}</Text>
              <Text style={styles.detail}>{selectedProduct.brand || selectedProduct.barcode} · catalog price used by default; changes apply only to this bill</Text>
              <View style={styles.priceEditRow}>
                {editingSelectedPrice ? (
                  <>
                    <Text style={styles.priceLabel}>₹</Text>
                    <TextInput value={selectedPrice} onChangeText={setSelectedPrice} accessibilityLabel="Bill unit price in INR" placeholder="Unit price" placeholderTextColor="#9AA19A" style={styles.priceInput} keyboardType="decimal-pad" maxLength={11} />
                    <Pressable onPress={() => setEditingSelectedPrice(false)}><Text style={styles.priceAction}>Done</Text></Pressable>
                  </>
                ) : (
                  <>
                    <Text style={styles.priceLabel}>Unit price</Text>
                    <Text style={styles.priceValue}>{parseBillPrice(selectedPrice) == null ? 'Not set' : formatINR(Number(selectedPrice))}</Text>
                    <Pressable accessibilityLabel="Change bill unit price" onPress={() => setEditingSelectedPrice(true)}><Text style={styles.priceAction}>Change</Text></Pressable>
                  </>
                )}
              </View>
              <Text style={styles.detail}>Available to bill: {selectedProduct.stockQuantity - (cart.find((item) => item.barcode === selectedProduct.barcode)?.quantity ?? 0)}</Text>
            </View>
            <TextInput value={quantity} onChangeText={setQuantity} accessibilityLabel="Scanned product quantity" style={styles.quantityInput} keyboardType="number-pad" maxLength={6} selectTextOnFocus />
            <Pressable onPress={addSelectedToBill} style={styles.addButton}><Ionicons name="add" size={22} color="#FFF" /></Pressable>
          </View>
        ) : null}

        {error ? <View style={styles.notice}><Ionicons name="alert-circle-outline" size={19} color="#9B7443" /><Text style={styles.noticeText}>{error}</Text></View> : null}
        {status ? <View style={styles.success}><Ionicons name="checkmark-circle-outline" size={19} color={green} /><Text style={styles.successText}>{status}</Text></View> : null}

        <View style={styles.cartHeader}><View><Text style={styles.sectionTitle}>Bill items</Text><Text style={styles.sectionHint}>{cart.length} product{cart.length === 1 ? '' : 's'} staged</Text></View><Ionicons name="receipt-outline" size={21} color="#8E9B77" /></View>
        {cart.length === 0 ? <Text style={styles.empty}>Scanned items will appear here. They are not deducted until you generate the bill.</Text> : cart.map((item) => {
          const linePrice = parseBillPrice(item.priceText);
          return (
            <View key={item.barcode} style={styles.cartRow}>
              <View style={styles.cartCopy}>
                <Text style={styles.productName}>{item.name}</Text>
                <View style={styles.priceEditRow}>
                  {item.editingPrice ? (
                    <>
                      <Text style={styles.priceLabel}>₹</Text>
                      <TextInput value={item.priceText} onChangeText={(value) => changeCartPrice(item.barcode, value)} accessibilityLabel={`Unit price for ${item.name}`} placeholder="Unit price" placeholderTextColor="#9AA19A" style={styles.cartPriceInput} keyboardType="decimal-pad" maxLength={11} />
                      <Pressable accessibilityLabel={`Save price for ${item.name}`} onPress={() => toggleCartPriceEditing(item.barcode)}><Text style={styles.priceAction}>Done</Text></Pressable>
                    </>
                  ) : (
                    <>
                      <Text style={styles.priceLabel}>Unit price</Text>
                      <Text style={styles.priceValue}>{linePrice == null ? 'Not set' : formatINR(linePrice)}</Text>
                      <Pressable accessibilityLabel={`Change price for ${item.name}`} onPress={() => toggleCartPriceEditing(item.barcode)}><Text style={styles.priceAction}>Change</Text></Pressable>
                    </>
                  )}
                </View>
                <Text style={styles.detail}>{linePrice == null ? 'Enter a price to include this item.' : `Line total: ${formatINR(linePrice * item.quantity)}`}</Text>
              </View>
              <Pressable accessibilityLabel={`Remove one ${item.name}`} onPress={() => changeCartQuantity(item, -1)} style={styles.quantityButton}><Ionicons name="remove" size={17} color={green} /></Pressable>
              <Text style={styles.cartQuantity}>{item.quantity}</Text>
              <Pressable accessibilityLabel={`Add one ${item.name}`} onPress={() => changeCartQuantity(item, 1)} style={styles.quantityButton}><Ionicons name="add" size={17} color={green} /></Pressable>
            </View>
          );
        })}
        {hasUnpricedItems ? <Text style={styles.priceWarning}>Enter a valid INR price for every item. Changes apply only to this bill and do not change catalog prices.</Text> : null}
      </ScrollView>
      <View style={styles.footer}>
        <View style={styles.totalRow}><Text style={styles.totalLabel}>Bill total</Text><Text style={styles.totalValue}>{hasUnpricedItems ? '—' : formatINR(stagedTotal)}</Text></View>
        <Pressable disabled={!canGenerate || busy} onPress={() => void generate()} style={[styles.generateButton, (!canGenerate || busy) && styles.disabled]}>
          {busy ? <ActivityIndicator color="#FFF" /> : <><Ionicons name="document-text-outline" size={19} color="#FFF" /><Text style={styles.generateText}>Generate bill & deduct stock</Text></>}
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F7F6F0' },
  permissionLoading: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F7F6F0' },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 18, paddingVertical: 8, gap: 12 },
  headerButton: { width: 40, height: 40, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: '#E9EEE5' },
  headerCopy: { flex: 1 },
  headerTitle: { color: '#26372C', fontWeight: '800', fontSize: 17 },
  headerHint: { color: '#788078', fontSize: 11, marginTop: 3 },
  cameraShell: { height: 235, marginHorizontal: 18, overflow: 'hidden', borderRadius: 20, backgroundColor: '#111' },
  cameraOverlay: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.2)' },
  frame: { width: 245, height: 145, alignItems: 'center', justifyContent: 'center' },
  corner: { position: 'absolute', width: 27, height: 27, borderColor: '#D5EDBA' },
  tl: { top: 0, left: 0, borderTopWidth: 4, borderLeftWidth: 4, borderTopLeftRadius: 10 },
  tr: { top: 0, right: 0, borderTopWidth: 4, borderRightWidth: 4, borderTopRightRadius: 10 },
  bl: { bottom: 0, left: 0, borderBottomWidth: 4, borderLeftWidth: 4, borderBottomLeftRadius: 10 },
  br: { bottom: 0, right: 0, borderBottomWidth: 4, borderRightWidth: 4, borderBottomRightRadius: 10 },
  cameraInstruction: { color: '#FFF', fontSize: 13, fontWeight: '700', marginTop: 12, textShadowColor: '#000', textShadowRadius: 6 },
  scroll: { flex: 1 },
  content: { paddingHorizontal: 18, paddingTop: 12, paddingBottom: 15 },
  manualRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  barcodeInput: { flex: 1, height: 45, borderWidth: 1, borderColor: '#E4E7DF', borderRadius: 13, paddingHorizontal: 12, color: '#26372C', backgroundColor: '#FFF' },
  manualButton: { width: 45, height: 45, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: green },
  selectedCard: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12, padding: 12, borderRadius: 15, backgroundColor: '#E9EEE5' },
  selectedCopy: { flex: 1 },
  productName: { color: '#29382E', fontSize: 14, fontWeight: '700' },
  detail: { color: '#7D887E', fontSize: 11, marginTop: 4 },
  priceEditRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 5 },
  priceValue: { color: '#304235', fontSize: 13, fontWeight: '700' },
  priceAction: { color: green, fontSize: 12, fontWeight: '700', paddingHorizontal: 5, paddingVertical: 6 },
  priceLabel: { color: '#657667', fontWeight: '700', fontSize: 13 },
  priceInput: { width: 92, height: 35, paddingHorizontal: 8, borderWidth: 1, borderColor: '#DDE3D9', borderRadius: 10, backgroundColor: '#FFF', color: '#26372C', fontSize: 13 },
  cartPriceInput: { width: 105, height: 34, paddingHorizontal: 8, borderWidth: 1, borderColor: '#E4E7DF', borderRadius: 10, backgroundColor: '#FFF', color: '#26372C', fontSize: 12 },
  quantityInput: { width: 58, height: 43, borderWidth: 1, borderColor: '#DDE3D9', borderRadius: 12, backgroundColor: '#FFF', color: '#26372C', textAlign: 'center', fontWeight: '700' },
  addButton: { width: 43, height: 43, borderRadius: 12, backgroundColor: green, alignItems: 'center', justifyContent: 'center' },
  notice: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10, padding: 11, borderRadius: 13, backgroundColor: '#F2EDE2' },
  noticeText: { flex: 1, color: '#756747', fontSize: 12, lineHeight: 17 },
  success: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10, padding: 11, borderRadius: 13, backgroundColor: '#E7EEE3' },
  successText: { flex: 1, color: green, fontSize: 12 },
  cartHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 18, marginBottom: 8 },
  sectionTitle: { color: '#29382E', fontSize: 17, fontWeight: '700' },
  sectionHint: { color: '#858D86', fontSize: 11, marginTop: 3 },
  empty: { color: '#858E85', fontSize: 12, lineHeight: 18, paddingVertical: 17, textAlign: 'center' },
  cartRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 11, borderBottomWidth: 1, borderBottomColor: '#E7E9E1', gap: 8 },
  cartCopy: { flex: 1 },
  quantityButton: { width: 29, height: 29, borderRadius: 10, backgroundColor: '#E8EEE4', alignItems: 'center', justifyContent: 'center' },
  cartQuantity: { minWidth: 21, textAlign: 'center', color: '#304235', fontSize: 13, fontWeight: '800' },
  priceWarning: { color: '#9B7443', fontSize: 11, marginTop: 10, lineHeight: 16 },
  footer: { paddingHorizontal: 18, paddingTop: 12, paddingBottom: 10, borderTopWidth: 1, borderTopColor: '#E8E9E1', backgroundColor: '#FFF' },
  totalRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
  totalLabel: { color: '#758075', fontSize: 13, fontWeight: '600' },
  totalValue: { color: '#26372C', fontSize: 19, fontWeight: '800' },
  generateButton: { minHeight: 49, borderRadius: 15, backgroundColor: green, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center' },
  generateText: { color: '#FFF', fontWeight: '700', fontSize: 14 },
  disabled: { opacity: 0.5 },
  cameraUnavailable: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 28, gap: 8, backgroundColor: '#1C2A21' },
  allowButton: { backgroundColor: '#A9C795', paddingVertical: 10, paddingHorizontal: 18, borderRadius: 12, marginTop: 5 },
  allowText: { color: '#203528', fontWeight: '700', fontSize: 13 },
});
