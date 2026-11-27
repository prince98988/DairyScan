import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { createAccount, deleteAccount, getAccounts, updateAccount, type ManagedAccount, type UserRole } from '@/lib/api';
import { useAuth } from '@/lib/auth';

const green = '#245B45';

export default function UserManagementScreen() {
  const { isAdmin } = useAuth();
  const [accounts, setAccounts] = useState<ManagedAccount[]>([]);
  const [editing, setEditing] = useState<ManagedAccount | null>(null);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [shopkeeperName, setShopkeeperName] = useState('');
  const [shopLocation, setShopLocation] = useState('');
  const [role, setRole] = useState<UserRole>('shopkeeper');
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const refreshAccounts = useCallback(async () => {
    setLoading(true);
    try {
      const result = await getAccounts();
      setAccounts(result.users);
      setError('');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not load accounts.');
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { void refreshAccounts(); }, [refreshAccounts]));

  const clearForm = () => {
    setEditing(null);
    setUsername('');
    setPassword('');
    setShopkeeperName('');
    setShopLocation('');
    setRole('shopkeeper');
  };

  const editAccount = (account: ManagedAccount) => {
    setEditing(account);
    setUsername(account.username);
    setPassword('');
    setShopkeeperName(account.shopkeeperName);
    setShopLocation(account.shopLocation);
    setRole(account.role);
    setError('');
    setSuccess('');
  };

  const save = async () => {
    const normalizedUsername = username.trim().toLowerCase();
    const normalizedName = shopkeeperName.trim();
    const normalizedLocation = shopLocation.trim();
    if (!/^[a-z0-9._-]{3,32}$/.test(normalizedUsername)) {
      setError('Username must be 3–32 lowercase letters, numbers, dots, underscores or hyphens.');
      return;
    }
    if ((!editing && password.length < 10) || (editing && password.length > 0 && password.length < 10) || password.length > 200) {
      setError(editing ? 'A new password must be at least 10 characters.' : 'Password must be at least 10 characters.');
      return;
    }
    if (role === 'shopkeeper' && (!normalizedName || !normalizedLocation)) {
      setError('Shopkeeper name and shop location are required for shopkeeper accounts.');
      return;
    }

    setBusy(true);
    setError('');
    setSuccess('');
    try {
      const accountDetails = {
        username: normalizedUsername,
        role,
        shopkeeperName: normalizedName,
        shopLocation: normalizedLocation,
      };
      if (editing) {
        await updateAccount(editing.id, { ...accountDetails, ...(password ? { password } : {}) });
        setSuccess(`${normalizedUsername} was updated.`);
      } else {
        await createAccount({ ...accountDetails, password });
        setSuccess(`${normalizedUsername} was created. Stock starts at 0 for every catalog product.`);
      }
      clearForm();
      await refreshAccounts();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not save the account.');
    } finally {
      setBusy(false);
    }
  };

  const confirmDelete = (account: ManagedAccount) => {
    Alert.alert(
      'Delete account permanently?',
      `${account.username}'s account, stock quantities, and scan history will be permanently deleted.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              setBusy(true);
              setError('');
              setSuccess('');
              try {
                await deleteAccount(account.id);
                if (editing?.id === account.id) clearForm();
                setSuccess(`${account.username} was deleted.`);
                await refreshAccounts();
              } catch (caught) {
                setError(caught instanceof Error ? caught.message : 'Could not delete the account.');
              } finally {
                setBusy(false);
              }
            })();
          },
        },
      ],
    );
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
          <View style={styles.headerCopy}><Text style={styles.eyebrow}>ADMIN CONTROL</Text><Text style={styles.title}>User accounts</Text></View>
        </View>
        <Text style={styles.subtitle}>Create and manage admin and shopkeeper access. Shopkeepers can scan products and update stock only.</Text>

        <View style={styles.form}>
          <Text style={styles.sectionTitle}>{editing ? 'Edit account' : 'Create account'}</Text>
          <Text style={styles.label}>USERNAME</Text>
          <TextInput value={username} onChangeText={setUsername} autoCapitalize="none" autoCorrect={false} placeholder="3–32 letters, numbers, dots, _ or -" placeholderTextColor="#9AA19A" style={styles.input} />
          <Text style={styles.label}>{editing ? 'NEW PASSWORD (OPTIONAL)' : 'PASSWORD'}</Text>
          <TextInput value={password} onChangeText={setPassword} secureTextEntry placeholder={editing ? 'Leave blank to keep current password' : 'At least 10 characters'} placeholderTextColor="#9AA19A" style={styles.input} />
          <Text style={styles.label}>ROLE</Text>
          <View style={styles.roleRow}>
            {(['shopkeeper', 'admin'] as const).map((option) => (
              <Pressable key={option} accessibilityRole="radio" accessibilityState={{ selected: role === option }} onPress={() => setRole(option)} style={[styles.roleOption, role === option && styles.roleSelected]}>
                <Ionicons name={role === option ? 'radio-button-on' : 'radio-button-off'} size={18} color={role === option ? green : '#8A958B'} />
                <Text style={[styles.roleText, role === option && styles.roleTextSelected]}>{option === 'admin' ? 'Admin' : 'Shopkeeper'}</Text>
              </Pressable>
            ))}
          </View>
          <Text style={styles.label}>SHOPKEEPER NAME{role === 'admin' ? ' (OPTIONAL)' : ''}</Text>
          <TextInput value={shopkeeperName} onChangeText={setShopkeeperName} placeholder="Name" placeholderTextColor="#9AA19A" style={styles.input} maxLength={120} />
          <Text style={styles.label}>SHOP LOCATION{role === 'admin' ? ' (OPTIONAL)' : ''}</Text>
          <TextInput value={shopLocation} onChangeText={setShopLocation} placeholder="Area, city or shop address" placeholderTextColor="#9AA19A" style={styles.input} maxLength={200} />
          {role === 'shopkeeper' ? <Text style={styles.roleHint}>Shopkeeper name and location are required. These details are visible only to admins.</Text> : <Text style={styles.roleHint}>Admins can manage products and user accounts.</Text>}
          {error ? <View style={styles.notice}><Ionicons name="alert-circle-outline" size={19} color="#9B7443" /><Text style={styles.noticeText}>{error}</Text></View> : null}
          {success ? <View style={styles.success}><Ionicons name="checkmark-circle-outline" size={19} color={green} /><Text style={styles.successText}>{success}</Text></View> : null}
          <View style={styles.formActions}>
            <Pressable disabled={busy} onPress={() => void save()} style={[styles.submit, busy && styles.disabled]}>
              {busy ? <ActivityIndicator color="#FFF" /> : <><Ionicons name={editing ? 'save-outline' : 'person-add-outline'} size={18} color="#FFF" /><Text style={styles.buttonText}>{editing ? 'Save changes' : 'Create account'}</Text></>}
            </Pressable>
            {editing ? <Pressable disabled={busy} onPress={clearForm} style={styles.cancelButton}><Text style={styles.cancelText}>Cancel</Text></Pressable> : null}
          </View>
        </View>

        <View style={styles.listHeading}>
          <View><Text style={styles.sectionTitle}>Accounts</Text><Text style={styles.listHint}>{accounts.length} user{accounts.length === 1 ? '' : 's'}</Text></View>
          <Pressable accessibilityLabel="Refresh accounts" onPress={() => void refreshAccounts()} style={styles.refreshButton}><Ionicons name="refresh-outline" size={19} color={green} /></Pressable>
        </View>
        {loading ? <ActivityIndicator style={styles.loader} color={green} /> : accounts.length === 0 ? <Text style={styles.empty}>No accounts found.</Text> : accounts.map((account) => (
          <View key={account.id} style={styles.accountRow}>
            <View style={styles.accountCopy}>
              <Text style={styles.accountName}>{account.shopkeeperName || account.username}</Text>
              <Text style={styles.accountInfo}>@{account.username} · {account.role === 'admin' ? 'Admin' : 'Shopkeeper'}</Text>
              {account.shopLocation ? <Text style={styles.accountLocation}><Ionicons name="location-outline" size={13} color="#858E85" /> {account.shopLocation}</Text> : null}
            </View>
            <Pressable accessibilityLabel={`Edit ${account.username}`} onPress={() => editAccount(account)} style={styles.iconButton}><Ionicons name="create-outline" size={19} color={green} /></Pressable>
            <Pressable accessibilityLabel={`Delete ${account.username}`} onPress={() => confirmDelete(account)} style={[styles.iconButton, styles.deleteButton]}><Ionicons name="trash-outline" size={18} color="#A34E43" /></Pressable>
          </View>
        ))}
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
  sectionTitle: { color: '#304136', fontSize: 16, fontWeight: '700' },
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
  formActions: { flexDirection: 'row', gap: 9 },
  submit: { minHeight: 49, flex: 1, borderRadius: 13, backgroundColor: green, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  buttonText: { color: '#FFF', fontWeight: '700', fontSize: 14 },
  cancelButton: { minHeight: 49, justifyContent: 'center', paddingHorizontal: 16, borderRadius: 13, backgroundColor: '#EDF0EA' },
  cancelText: { color: '#657667', fontWeight: '700' },
  disabled: { opacity: 0.6 },
  listHeading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 24, marginBottom: 8 },
  listHint: { color: '#858D86', fontSize: 11, marginTop: 3 },
  refreshButton: { width: 38, height: 38, borderRadius: 12, backgroundColor: '#E9EEE5', alignItems: 'center', justifyContent: 'center' },
  loader: { marginVertical: 22 },
  empty: { color: '#858E85', fontSize: 12, paddingVertical: 18, textAlign: 'center' },
  accountRow: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: '#E7E9E1', paddingVertical: 12 },
  accountCopy: { flex: 1, paddingRight: 8 },
  accountName: { color: '#29382E', fontSize: 14, fontWeight: '700' },
  accountInfo: { color: '#858E85', fontSize: 11, marginTop: 4, textTransform: 'capitalize' },
  accountLocation: { color: '#858E85', fontSize: 11, marginTop: 4 },
  iconButton: { width: 37, height: 37, borderRadius: 12, backgroundColor: '#E9EEE5', alignItems: 'center', justifyContent: 'center', marginLeft: 6 },
  deleteButton: { backgroundColor: '#F5E9E5' },
  denied: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  backButton: { backgroundColor: green, paddingVertical: 13, paddingHorizontal: 18, borderRadius: 13, marginTop: 18 },
});
