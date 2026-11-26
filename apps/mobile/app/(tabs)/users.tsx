import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { createAccount, type UserRole } from '@/lib/api';
import { useAuth } from '@/lib/auth';

const green = '#245B45';

export default function UserManagementScreen() {
  const { isAdmin } = useAuth();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>('shopkeeper');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const create = async () => {
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      const { user } = await createAccount(username, password, role);
      setSuccess(`${user.username} was created as ${user.role}. Stock starts at 0 for every catalog product.`);
      setUsername('');
      setPassword('');
      setRole('shopkeeper');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not create the account.');
    } finally {
      setBusy(false);
    }
  };

  if (!isAdmin) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.denied}>
          <Ionicons name="lock-closed-outline" size={30} color={green} />
          <Text style={styles.title}>Admin access required</Text>
          <Pressable onPress={() => router.replace('/')} style={styles.backButton}><Text style={styles.buttonText}>Back to inventory</Text></Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView edges={['top']} style={styles.safe}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.header}>
          <Pressable accessibilityLabel="Back to product catalog" onPress={() => router.back()} style={styles.back}><Ionicons name="arrow-back" size={20} color={green} /></Pressable>
          <View style={styles.headerCopy}><Text style={styles.eyebrow}>ADMIN CONTROL</Text><Text style={styles.title}>Create account</Text></View>
        </View>
        <Text style={styles.subtitle}>Admins create each username and password. Shopkeepers can scan products and update stock only.</Text>

        <View style={styles.form}>
          <Text style={styles.label}>USERNAME</Text>
          <TextInput value={username} onChangeText={setUsername} autoCapitalize="none" autoCorrect={false} placeholder="3–32 letters, numbers, dots, _ or -" placeholderTextColor="#9AA19A" style={styles.input} />
          <Text style={styles.label}>PASSWORD</Text>
          <TextInput value={password} onChangeText={setPassword} secureTextEntry placeholder="At least 10 characters" placeholderTextColor="#9AA19A" style={styles.input} />
          <Text style={styles.label}>ROLE</Text>
          <View style={styles.roleRow}>
            {(['shopkeeper', 'admin'] as const).map((option) => (
              <Pressable key={option} accessibilityRole="radio" accessibilityState={{ selected: role === option }} onPress={() => setRole(option)} style={[styles.roleOption, role === option && styles.roleSelected]}>
                <Ionicons name={role === option ? 'radio-button-on' : 'radio-button-off'} size={18} color={role === option ? green : '#8A958B'} />
                <Text style={[styles.roleText, role === option && styles.roleTextSelected]}>{option === 'admin' ? 'Admin' : 'Shopkeeper'}</Text>
              </Pressable>
            ))}
          </View>
          {role === 'shopkeeper' ? <Text style={styles.roleHint}>Shopkeepers can scan products and manage quantities in their own stock. They cannot manage products or accounts.</Text> : <Text style={styles.roleHint}>Admins can manage products and create accounts.</Text>}
          {error ? <View style={styles.notice}><Ionicons name="alert-circle-outline" size={19} color="#9B7443" /><Text style={styles.noticeText}>{error}</Text></View> : null}
          {success ? <View style={styles.success}><Ionicons name="checkmark-circle-outline" size={19} color={green} /><Text style={styles.successText}>{success}</Text></View> : null}
          <Pressable disabled={busy} onPress={() => void create()} style={[styles.submit, busy && styles.disabled]}>
            {busy ? <ActivityIndicator color="#FFF" /> : <><Ionicons name="person-add-outline" size={18} color="#FFF" /><Text style={styles.buttonText}>Create account</Text></>}
          </Pressable>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F7F6F0' },
  content: { padding: 22, paddingBottom: 40 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 8 },
  back: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: '#E9EEE5' },
  headerCopy: { flex: 1 },
  eyebrow: { color: '#76906D', fontWeight: '700', fontSize: 10, letterSpacing: 1.4 },
  title: { color: '#26372C', fontWeight: '800', fontSize: 26, marginTop: 3 },
  subtitle: { color: '#7C867D', fontSize: 13, lineHeight: 19, marginTop: 14, marginBottom: 18 },
  form: { backgroundColor: '#FFF', borderRadius: 18, padding: 17, borderWidth: 1, borderColor: '#E8E9E1' },
  label: { color: '#718071', fontSize: 10, fontWeight: '700', letterSpacing: 1.1, marginBottom: 7, marginTop: 5 },
  input: { height: 49, borderWidth: 1, borderColor: '#E4E7DF', borderRadius: 12, paddingHorizontal: 12, marginBottom: 13, color: '#26372C', backgroundColor: '#FBFCF8' },
  roleRow: { flexDirection: 'row', gap: 9, marginBottom: 8 },
  roleOption: { flex: 1, minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, borderWidth: 1, borderColor: '#E4E7DF', borderRadius: 12, backgroundColor: '#FBFCF8' },
  roleSelected: { borderColor: '#9AB795', backgroundColor: '#E9EEE5' },
  roleText: { color: '#6E796F', fontSize: 13, fontWeight: '600' },
  roleTextSelected: { color: green },
  roleHint: { color: '#858E85', fontSize: 11, lineHeight: 16, marginTop: 4, marginBottom: 14 },
  notice: { flexDirection: 'row', gap: 8, padding: 11, borderRadius: 12, backgroundColor: '#F2EDE2', marginBottom: 12 },
  noticeText: { flex: 1, color: '#756747', fontSize: 12, lineHeight: 17 },
  success: { flexDirection: 'row', gap: 8, padding: 11, borderRadius: 12, backgroundColor: '#E7EEE3', marginBottom: 12 },
  successText: { flex: 1, color: green, fontSize: 12, lineHeight: 17 },
  submit: { minHeight: 49, borderRadius: 13, backgroundColor: green, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  buttonText: { color: '#FFF', fontWeight: '700', fontSize: 14 },
  disabled: { opacity: 0.6 },
  denied: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  backButton: { backgroundColor: green, paddingVertical: 13, paddingHorizontal: 18, borderRadius: 13, marginTop: 18 },
});
