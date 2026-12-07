import { useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Stack, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { AuthProvider, useAuth } from '@/lib/auth';

export default function RootLayout() {
  return (
    <AuthProvider>
      <StatusBar style="dark" />
      <AuthNavigator />
    </AuthProvider>
  );
}

function AuthNavigator() {
  const { ready, signedIn } = useAuth();
  const segments = useSegments();
  const router = useRouter();

  useEffect(() => {
    if (!ready) return;
    const inAuthFlow = segments[0] === 'login' || segments[0] === 'signup';
    if (!signedIn && !inAuthFlow) router.replace('/login');
    else if (signedIn && inAuthFlow) router.replace('/(tabs)');
  }, [ready, signedIn, segments, router]);

  if (!ready) return <View style={{ flex: 1, backgroundColor: '#F7F6F0', alignItems: 'center', justifyContent: 'center' }}><ActivityIndicator color="#245B45" /></View>;

  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: '#F7F6F0' } }}>
      <Stack.Screen name="login" />
      <Stack.Screen name="signup" />
      <Stack.Screen name="(tabs)" />
      <Stack.Screen name="scanner" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
      <Stack.Screen name="add-item" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
      <Stack.Screen name="barcode-catalog" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
      <Stack.Screen name="bill" />
      <Stack.Screen name="product/[barcode]" />
    </Stack>
  );
}
