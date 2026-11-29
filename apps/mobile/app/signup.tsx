import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

const green = '#245B45';

export default function SignupScreen() {
  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.content}>
        <View style={styles.logo}>
          <Ionicons name="leaf" size={27} color="#FFF" />
        </View>
        <Text style={styles.brand}>DairyScan</Text>
        <Text style={styles.title}>Sign up</Text>
        <Text style={styles.contact}>Contact 9265533619</Text>
        <Pressable accessibilityRole="button" style={styles.backButton} onPress={() => router.replace('/login')}>
          <Ionicons name="arrow-back" size={18} color={green} />
          <Text style={styles.backText}>Back to sign in</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F7F6F0' },
  content: { flex: 1, justifyContent: 'center', paddingHorizontal: 28 },
  logo: { width: 56, height: 56, borderRadius: 19, backgroundColor: green, alignItems: 'center', justifyContent: 'center', marginBottom: 13 },
  brand: { color: '#304136', fontSize: 18, fontWeight: '800', letterSpacing: -0.5 },
  title: { color: '#26372C', fontWeight: '800', fontSize: 34, letterSpacing: -1, marginTop: 36 },
  contact: { color: '#657667', fontSize: 16, marginTop: 12 },
  backButton: { height: 50, borderWidth: 1, borderColor: '#DCE5DB', borderRadius: 15, marginTop: 30, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9, backgroundColor: '#FFF' },
  backText: { color: green, fontWeight: '700', fontSize: 14 },
});
