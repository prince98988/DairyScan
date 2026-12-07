import { useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '@/lib/auth';

const green = '#245B45';

export default function LoginScreen() {
  const { signIn } = useAuth();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async () => {
    if (!username.trim() || !password) {
      setError('Enter the username and password provided by your admin.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await signIn(username.trim(), password);
      router.replace('/(tabs)');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not sign in. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView edges={['top', 'bottom']} style={styles.safe}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.logo}><Ionicons name="leaf" size={27} color="#FFF" /></View>
          <Text style={styles.brand}>DairyScan</Text>
          <Text style={styles.eyebrow}>YOUR DAIRY INVENTORY</Text>
          <Text style={styles.title}>Welcome{ '\n' }back.</Text>
          <Text style={styles.subtitle}>Sign in with the username and password your admin gave you.</Text>
          <Text style={styles.label}>USERNAME</Text>
          <View style={styles.inputWrap}><Ionicons name="person-outline" size={18} color="#809083" /><TextInput value={username} onChangeText={setUsername} autoCapitalize="none" autoCorrect={false} autoComplete="username" placeholder="Your username" placeholderTextColor="#A0A8A0" style={styles.input} returnKeyType="next" /></View>
          <Text style={[styles.label, styles.passwordLabel]}>PASSWORD</Text>
          <View style={styles.inputWrap}><Ionicons name="lock-closed-outline" size={18} color="#809083" /><TextInput value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" autoComplete="current-password" placeholder="Your password" placeholderTextColor="#A0A8A0" style={styles.input} returnKeyType="go" onSubmitEditing={() => void submit()} /></View>
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <Pressable style={[styles.button, busy && styles.buttonBusy]} disabled={busy} onPress={() => void submit()}>{busy ? <ActivityIndicator color="#FFF" /> : <><Text style={styles.buttonText}>Sign in</Text><Ionicons name="arrow-forward" size={19} color="#FFF" /></>}</Pressable>
          <Pressable accessibilityRole="button" style={styles.signUpButton} onPress={() => router.push('/signup')}><Text style={styles.signUpText}>Sign up</Text><Ionicons name="person-add-outline" size={18} color={green} /></Pressable>
          <Text style={styles.footnote}>Need access? Ask your DairyScan administrator to create an account.</Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({ safe: { flex: 1, backgroundColor: '#F7F6F0' }, flex: { flex: 1 }, content: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: 28, paddingVertical: 24 }, logo: { width: 56, height: 56, borderRadius: 19, backgroundColor: green, alignItems: 'center', justifyContent: 'center', marginBottom: 13 }, brand: { color: '#304136', fontSize: 18, fontWeight: '800', letterSpacing: -0.5 }, eyebrow: { color: '#7D9476', fontWeight: '700', fontSize: 10, letterSpacing: 1.6, marginTop: 44 }, title: { color: '#26372C', fontWeight: '800', fontSize: 38, letterSpacing: -1.6, lineHeight: 43, marginTop: 9 }, subtitle: { color: '#7D877E', fontSize: 13, lineHeight: 20, marginTop: 12, marginBottom: 29 }, label: { color: '#657667', fontWeight: '700', fontSize: 10, letterSpacing: 1.1, marginBottom: 8 }, inputWrap: { height: 53, flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderColor: '#E4E7DF', borderRadius: 15, backgroundColor: '#FFF', paddingHorizontal: 14 }, input: { flex: 1, color: '#2D3C31', fontSize: 14 }, passwordLabel: { marginTop: 18 }, error: { color: '#A34E43', fontSize: 12, lineHeight: 18, marginTop: 13 }, button: { height: 53, backgroundColor: green, borderRadius: 16, marginTop: 24, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 9 }, buttonBusy: { opacity: 0.75 }, buttonText: { color: '#FFF', fontWeight: '700', fontSize: 14 }, signUpButton: { height: 53, backgroundColor: '#FFF', borderWidth: 1, borderColor: '#DCE5DB', borderRadius: 16, marginTop: 12, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 9 }, signUpText: { color: green, fontWeight: '700', fontSize: 14 }, footnote: { color: '#959D94', textAlign: 'center', fontSize: 11, lineHeight: 17, marginTop: 20 },
});
