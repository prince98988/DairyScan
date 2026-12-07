import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router, type Href } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

const green = '#245B45';

export default function AdminHomeScreen() {
  return (
    <SafeAreaView edges={['top']} style={styles.safe}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.eyebrow}>ADMIN CONTROL</Text>
        <Text style={styles.title}>Administration</Text>
        <Text style={styles.subtitle}>Shopkeepers create and manage products in their own private inventory.</Text>
        <Pressable onPress={() => router.push('/users')} style={styles.action}>
          <Ionicons name="people-outline" size={20} color={green} />
          <Text style={styles.actionText}>Manage user accounts</Text>
          <Ionicons name="arrow-forward" size={18} color={green} />
        </Pressable>
        <Pressable onPress={() => router.push('/barcode-catalog' as Href)} style={styles.action}>
          <Ionicons name="barcode-outline" size={20} color={green} />
          <Text style={styles.actionText}>Manage barcode names</Text>
          <Ionicons name="arrow-forward" size={18} color={green} />
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F7F6F0' },
  content: { padding: 22, paddingBottom: 40 },
  eyebrow: { color: '#76906D', fontWeight: '700', fontSize: 10, letterSpacing: 1.4, marginTop: 10 },
  title: { color: '#26372C', fontWeight: '800', fontSize: 30, marginTop: 6 },
  subtitle: { color: '#7C867D', marginTop: 6, marginBottom: 18, lineHeight: 20 },
  action: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, borderRadius: 15, backgroundColor: '#E9EEE5', marginBottom: 10 },
  actionText: { flex: 1, color: green, fontSize: 14, fontWeight: '700' },
});
