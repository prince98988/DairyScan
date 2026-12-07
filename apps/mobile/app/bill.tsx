import { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getCurrentBill } from '@/lib/current-bill';
import type { Bill } from '@/lib/api';
import { useAuth } from '@/lib/auth';

const green = '#245B45';

const formatINR = (amount: number) => new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
}).format(amount);

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character] ?? character);
}

function createBillHtml(bill: Bill, shopkeeperName: string, shopLocation: string) {
  const rows = bill.items.map((item) => `
    <tr>
      <td><strong>${escapeHtml(item.name)}</strong></td>
      <td class="number">${item.quantity}</td>
      <td class="number">${formatINR(item.unitPrice)}</td>
      <td class="number">${formatINR(item.lineTotal)}</td>
    </tr>
  `).join('');

  return `<!doctype html>
    <html><head><meta name="viewport" content="width=device-width, initial-scale=1">
    <style>
      @page { size: A4; margin: 18mm; }
      * { box-sizing: border-box; }
      body { font-family: Arial, sans-serif; color: #26372c; margin: 0; }
      .brand { color: #245b45; font-size: 13px; font-weight: bold; letter-spacing: 1.5px; text-transform: uppercase; }
      .shop-name { color: #26372c; font-size: 13px; font-weight: bold; margin-top: 16px; }
      .shop-address { color: #788078; font-size: 11px; line-height: 1.45; margin-top: 3px; }
      h1 { margin: 8px 0 4px; font-size: 28px; }
      .date { color: #788078; font-size: 12px; margin-bottom: 26px; }
      table { width: 100%; border-collapse: collapse; }
      th, td { padding: 12px 8px; border-bottom: 1px solid #e5e9e2; text-align: left; }
      th { color: #68756b; font-size: 11px; text-transform: uppercase; letter-spacing: .5px; }
      td { font-size: 13px; }
      .number { text-align: right; white-space: nowrap; }
      small { display: block; color: #929a93; font-size: 10px; margin-top: 4px; }
      .summary { border-top: 2px solid #245b45; margin-top: 20px; padding-top: 14px; text-align: right; }
      .total-label { color: #68756b; font-size: 12px; }
      .total { color: #245b45; font-size: 23px; font-weight: bold; margin-top: 5px; }
      .thanks { border-top: 1px solid #e5e9e2; color: #788078; font-size: 11px; margin-top: 30px; padding-top: 14px; text-align: center; }
    </style></head>
    <body>
      <div class="brand">DairyScan</div>
      ${shopkeeperName ? `<div class="shop-name">${escapeHtml(shopkeeperName)}</div>` : ''}
      ${shopLocation ? `<div class="shop-address">${escapeHtml(shopLocation)}</div>` : ''}
      <h1>Bill / Receipt</h1>
      <div class="date">Generated ${escapeHtml(new Date(bill.generatedAt).toLocaleString('en-IN'))}</div>
      <table>
        <thead><tr><th>Product</th><th class="number">Qty</th><th class="number">Unit price</th><th class="number">Amount</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
      <div class="summary"><div class="total-label">Total (${bill.items.reduce((sum, item) => sum + item.quantity, 0)} items)</div><div class="total">${formatINR(bill.total)}</div></div>
      <div class="thanks">Thank you for your purchase.</div>
    </body></html>`;
}

export default function BillScreen() {
  const [bill] = useState(getCurrentBill);
  const { user } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const printStyles = document.createElement('style');
    printStyles.textContent = `
      @media print {
        @page { size: A4; margin: 14mm; }
        body * { visibility: hidden !important; }
        #bill-printable, #bill-printable * { visibility: visible !important; }
        #bill-printable { position: absolute !important; left: 0 !important; top: 0 !important; width: 100% !important; max-width: none !important; margin: 0 !important; box-shadow: none !important; }
        #bill-screen-header, #bill-actions, #bill-feedback { display: none !important; }
      }
    `;
    document.head.appendChild(printStyles);
    return () => printStyles.remove();
  }, []);

  const printBill = async () => {
    if (!bill || busy) return;
    setBusy(true);
    setError('');
    setStatus('');
    try {
      if (Platform.OS === 'web') {
        window.print();
      } else {
        await Print.printAsync({ html: createBillHtml(bill, user?.shopkeeperName ?? '', user?.shopLocation ?? '') });
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not open the print dialog.');
    } finally {
      setBusy(false);
    }
  };

  const sharePdf = async () => {
    if (!bill || busy) return;
    setBusy(true);
    setError('');
    setStatus('');
    try {
      const file = await Print.printToFileAsync({ html: createBillHtml(bill, user?.shopkeeperName ?? '', user?.shopLocation ?? '') });
      if (!await Sharing.isAvailableAsync()) {
        throw new Error(`PDF created at ${file.uri}, but sharing is not available on this device.`);
      }
      await Sharing.shareAsync(file.uri, {
        mimeType: 'application/pdf',
        dialogTitle: 'Share DairyScan bill',
        UTI: 'com.adobe.pdf',
      });
      setStatus('PDF bill ready to share.');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not create or share the PDF.');
    } finally {
      setBusy(false);
    }
  };

  if (!bill) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.header}>
          <Pressable accessibilityLabel="Back to inventory" style={styles.backButton} onPress={() => router.replace('/(tabs)')}>
            <Ionicons name="arrow-back" size={21} color={green} />
          </Pressable>
          <Text style={styles.headerTitle}>Bill</Text>
          <View style={styles.backButton} />
        </View>
        <View style={styles.emptyState}>
          <Ionicons name="receipt-outline" size={38} color="#8E9B77" />
          <Text style={styles.emptyTitle}>No bill to show</Text>
          <Text style={styles.emptyText}>Generate a bill from the scanner to view it here.</Text>
          <Pressable style={styles.primaryButton} onPress={() => router.replace('/(tabs)')}>
            <Text style={styles.primaryButtonText}>Back to inventory</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <View nativeID="bill-screen-header" style={styles.header}>
        <Pressable accessibilityLabel="Back to inventory" style={styles.backButton} onPress={() => router.replace('/(tabs)')}>
          <Ionicons name="arrow-back" size={21} color={green} />
        </Pressable>
        <Text style={styles.headerTitle}>Your bill</Text>
        <View style={styles.backButton} />
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        <View nativeID="bill-printable" style={styles.receipt}>
          <View style={styles.receiptBrandRow}>
            <View style={styles.brandIcon}><Ionicons name="water" size={22} color="#FFF" /></View>
            <View>
              <Text style={styles.brandName}>DairyScan</Text>
              <Text style={styles.brandSub}>PURCHASE RECEIPT</Text>
            </View>
          </View>
          {user?.shopkeeperName ? <Text style={styles.shopName}>{user.shopkeeperName}</Text> : null}
          {user?.shopLocation ? <Text style={styles.shopAddress}>{user.shopLocation}</Text> : null}
          <Text style={styles.receiptTitle}>Bill / Receipt</Text>
          <Text style={styles.generatedAt}>Generated {new Date(bill.generatedAt).toLocaleString('en-IN')}</Text>

          <View style={styles.tableHeader}>
            <Text style={[styles.tableHeading, styles.productColumn]}>Product</Text>
            <Text style={[styles.tableHeading, styles.qtyColumn]}>Qty</Text>
            <Text style={[styles.tableHeading, styles.priceColumn]}>Price</Text>
            <Text style={[styles.tableHeading, styles.amountColumn]}>Amount</Text>
          </View>
          {bill.items.map((item) => (
            <View key={item.barcode} style={styles.itemRow}>
              <View style={styles.productColumn}>
                <Text style={styles.itemName}>{item.name}</Text>
              </View>
              <Text style={[styles.itemValue, styles.qtyColumn]}>{item.quantity}</Text>
              <Text style={[styles.itemValue, styles.priceColumn]}>{formatINR(item.unitPrice)}</Text>
              <Text style={[styles.itemValue, styles.amountColumn]}>{formatINR(item.lineTotal)}</Text>
            </View>
          ))}

          <View style={styles.totalRow}>
            <Text style={styles.totalLabel}>TOTAL ({bill.items.reduce((sum, item) => sum + item.quantity, 0)} ITEMS)</Text>
            <Text style={styles.totalValue}>{formatINR(bill.total)}</Text>
          </View>
          <Text style={styles.thanks}>Thank you for your purchase.</Text>
        </View>
      </ScrollView>

      {error ? <Text nativeID="bill-feedback" style={styles.error}>{error}</Text> : null}
      {status ? <Text nativeID="bill-feedback" style={styles.status}>{status}</Text> : null}
      <View nativeID="bill-actions" style={styles.actions}>
        <Pressable disabled={busy} onPress={() => void printBill()} style={[styles.primaryButton, busy && styles.disabled]}>
          {busy ? <ActivityIndicator color="#FFF" /> : <><Ionicons name="print-outline" size={19} color="#FFF" /><Text style={styles.primaryButtonText}>Print / Save as PDF</Text></>}
        </Pressable>
        {Platform.OS !== 'web' ? (
          <Pressable disabled={busy} onPress={() => void sharePdf()} style={[styles.secondaryButton, busy && styles.disabled]}>
            <Ionicons name="share-outline" size={19} color={green} />
            <Text style={styles.secondaryButtonText}>Share PDF</Text>
          </Pressable>
        ) : null}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F7F6F0' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18, paddingVertical: 8 },
  backButton: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: '#E9EEE5' },
  headerTitle: { color: '#26372C', fontWeight: '800', fontSize: 17 },
  content: { alignItems: 'center', paddingHorizontal: 16, paddingTop: 10, paddingBottom: 20 },
  receipt: { width: '100%', maxWidth: 720, backgroundColor: '#FFF', borderRadius: 18, padding: 24, borderWidth: 1, borderColor: '#E8E9E1', shadowColor: '#1D3526', shadowOpacity: 0.06, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 2 },
  receiptBrandRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingBottom: 18, borderBottomWidth: 1, borderBottomColor: '#E8E9E1' },
  brandIcon: { width: 40, height: 40, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: green },
  brandName: { color: green, fontSize: 15, fontWeight: '800', letterSpacing: 1 },
  brandSub: { color: '#859087', fontSize: 9, fontWeight: '700', letterSpacing: 1.2, marginTop: 3 },
  shopName: { color: '#29382E', fontSize: 13, fontWeight: '700', marginTop: 16 },
  shopAddress: { color: '#788078', fontSize: 11, lineHeight: 16, marginTop: 3 },
  receiptTitle: { color: '#26372C', fontSize: 22, fontWeight: '800', marginTop: 20 },
  generatedAt: { color: '#788078', fontSize: 11, marginTop: 5, marginBottom: 20 },
  tableHeader: { flexDirection: 'row', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#DDE3D9', backgroundColor: '#F8F9F5' },
  tableHeading: { color: '#68756B', fontSize: 10, fontWeight: '800', textTransform: 'uppercase' },
  productColumn: { flex: 1, minWidth: 90, paddingRight: 6 },
  qtyColumn: { width: 38, textAlign: 'right' },
  priceColumn: { width: 78, textAlign: 'right' },
  amountColumn: { width: 82, textAlign: 'right' },
  itemRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#ECEEE8' },
  itemName: { color: '#29382E', fontSize: 12, fontWeight: '700' },
  itemValue: { color: '#445349', fontSize: 10, fontWeight: '600' },
  totalRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 10, paddingTop: 14, borderTopWidth: 2, borderTopColor: green },
  totalLabel: { color: '#526055', fontSize: 12, fontWeight: '800', letterSpacing: 1 },
  totalValue: { color: green, fontSize: 21, fontWeight: '800' },
  thanks: { color: '#8A948B', textAlign: 'center', fontSize: 11, marginTop: 24 },
  actions: { paddingHorizontal: 18, paddingTop: 10, paddingBottom: 12, gap: 9, borderTopWidth: 1, borderTopColor: '#E8E9E1', backgroundColor: '#FFF' },
  primaryButton: { minHeight: 48, borderRadius: 14, backgroundColor: green, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 18 },
  primaryButtonText: { color: '#FFF', fontSize: 13, fontWeight: '700' },
  secondaryButton: { minHeight: 44, borderRadius: 14, borderWidth: 1, borderColor: '#DDE3D9', backgroundColor: '#F8F9F5', flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center' },
  secondaryButtonText: { color: green, fontSize: 13, fontWeight: '700' },
  disabled: { opacity: 0.55 },
  error: { color: '#8C553D', fontSize: 12, textAlign: 'center', paddingHorizontal: 16, paddingVertical: 8 },
  status: { color: green, fontSize: 12, textAlign: 'center', paddingHorizontal: 16, paddingVertical: 8 },
  emptyState: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 30 },
  emptyTitle: { color: '#29382E', fontSize: 18, fontWeight: '800', marginTop: 14 },
  emptyText: { color: '#788078', fontSize: 13, textAlign: 'center', marginTop: 7, marginBottom: 18 },
});
