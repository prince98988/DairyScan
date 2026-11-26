import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getProduct, Product } from '@/lib/api';

const green = '#245B45';

export default function ProductScreen() {
  const { barcode } = useLocalSearchParams<{ barcode: string }>();
  const [product, setProduct] = useState<Product | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!barcode) return;
    getProduct(barcode).then((result) => setProduct(result.product)).catch((caught: unknown) => setError(caught instanceof Error ? caught.message : 'Product lookup failed.')).finally(() => setLoading(false));
  }, [barcode]);

  return (
    <SafeAreaView edges={['top']}>
      <View style={styles.safe}>
      <View style={styles.header}><Pressable style={styles.back} onPress={() => router.back()}><Ionicons name="arrow-back" size={21} color="#34483A" /></Pressable><Text style={styles.headerTitle}>Product details</Text><View style={styles.back} /></View>
      {loading ? <ActivityIndicator style={styles.loader} color={green} /> : product ? (
        <ScrollView contentContainerStyle={styles.content}>
          <View style={styles.hero}><View style={styles.productIcon}><Ionicons name="water" size={43} color={green} /></View><View style={styles.categoryPill}><Text style={styles.categoryText}>{product.category}</Text></View><Text style={styles.name}>{product.name}</Text><Text style={styles.brand}>{product.brand}</Text><Text style={styles.price}>{product.unitPrice == null ? 'Price not set' : `₹${product.unitPrice.toFixed(2)}`}</Text></View>
          <View style={styles.card}><Text style={styles.cardTitle}>About this product</Text><Text style={styles.description}>{product.description || 'No description is available yet.'}</Text></View>
          <View style={styles.card}><View style={styles.detailHeading}><Ionicons name="calendar-outline" size={19} color={green} /><Text style={styles.detailTitle}>Shelf-life guidance</Text></View><Text style={styles.detailValue}>{product.shelfLifeDays ? `About ${product.shelfLifeDays} days` : 'Not available'}</Text><Text style={styles.detailNote}>Follow the package date and storage instructions. Shelf life can vary after opening.</Text></View>
          <View style={styles.barcodeCard}><Ionicons name="barcode-outline" size={20} color="#718176" /><Text style={styles.barcode}>{barcode}</Text></View>
          <Text style={styles.disclaimer}>This catalog information is general guidance and does not determine whether food is safe to consume.</Text>
        </ScrollView>
      ) : (
        <View style={styles.notFound}><View style={styles.notFoundIcon}><Ionicons name="search-outline" size={27} color={green} /></View><Text style={styles.notFoundTitle}>Product not found</Text><Text style={styles.notFoundText}>{error || `Barcode ${barcode} isn’t in the catalog yet.`}</Text><Pressable style={styles.homeButton} onPress={() => router.replace('/')}><Text style={styles.homeButtonText}>Back to discover</Text></Pressable></View>
      )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({ safe: { flex: 1, backgroundColor: '#F7F6F0' }, header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingVertical: 11 }, back: { width: 42, height: 42, borderRadius: 15, backgroundColor: '#E9EEE5', alignItems: 'center', justifyContent: 'center' }, headerTitle: { color: '#304136', fontSize: 15, fontWeight: '700' }, loader: { marginTop: 70 }, content: { paddingHorizontal: 22, paddingBottom: 35 }, hero: { alignItems: 'center', paddingTop: 22, paddingBottom: 25 }, productIcon: { width: 114, height: 114, borderRadius: 38, backgroundColor: '#E5EDE1', alignItems: 'center', justifyContent: 'center', marginBottom: 16 }, categoryPill: { backgroundColor: '#E9EEE5', borderRadius: 20, paddingHorizontal: 12, paddingVertical: 6 }, categoryText: { color: green, fontSize: 10, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.8 }, name: { color: '#26372C', fontWeight: '800', fontSize: 25, letterSpacing: -0.5, marginTop: 12, textAlign: 'center' }, brand: { color: '#7B867D', fontSize: 14, marginTop: 5 }, price: { color: green, fontWeight: '800', fontSize: 18, marginTop: 8 }, card: { backgroundColor: '#FFF', borderRadius: 18, padding: 17, marginBottom: 12, borderWidth: 1, borderColor: '#ECEDE7' }, cardTitle: { color: '#35463A', fontSize: 14, fontWeight: '700', marginBottom: 9 }, description: { color: '#778179', fontSize: 13, lineHeight: 20 }, detailHeading: { flexDirection: 'row', alignItems: 'center', gap: 8 }, detailTitle: { color: '#35463A', fontSize: 14, fontWeight: '700' }, detailValue: { color: '#304B38', fontSize: 17, fontWeight: '700', marginTop: 13 }, detailNote: { color: '#858D86', fontSize: 11, lineHeight: 17, marginTop: 6 }, barcodeCard: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#EEF0E9', padding: 14, borderRadius: 15, marginTop: 3 }, barcode: { color: '#57665A', fontSize: 13, letterSpacing: 1.2 }, disclaimer: { color: '#999F96', fontSize: 10, lineHeight: 15, textAlign: 'center', marginTop: 16, paddingHorizontal: 8 }, notFound: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32 }, notFoundIcon: { width: 58, height: 58, borderRadius: 20, backgroundColor: '#E6EDE2', alignItems: 'center', justifyContent: 'center' }, notFoundTitle: { color: '#304136', fontSize: 19, fontWeight: '800', marginTop: 15 }, notFoundText: { color: '#7E8980', textAlign: 'center', fontSize: 13, lineHeight: 20, marginTop: 8 }, homeButton: { backgroundColor: green, paddingVertical: 13, paddingHorizontal: 18, borderRadius: 14, marginTop: 20 }, homeButtonText: { color: '#FFF', fontSize: 13, fontWeight: '700' },
});
