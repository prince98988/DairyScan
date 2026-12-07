import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '@/lib/auth';

const green = '#245B45';

export default function TabLayout() {
  const { isAdmin } = useAuth();

  return (
    <Tabs screenOptions={{
      headerShown: false,
      tabBarActiveTintColor: green,
      tabBarInactiveTintColor: '#8B938B',
      tabBarStyle: { height: 66, paddingTop: 8, paddingBottom: 8, borderTopColor: '#E8E9E1', backgroundColor: '#FFF' },
      tabBarLabelStyle: { fontSize: 11, fontWeight: '600' },
    }}>
      <Tabs.Screen name="billing" options={{ href: isAdmin ? null : undefined, title: 'Bill', tabBarIcon: ({ color, size }) => <Ionicons name="receipt-outline" color={color} size={size} /> }} />
      <Tabs.Screen name="index" options={{ title: 'Inventory', tabBarIcon: ({ color, size }) => <Ionicons name="cube-outline" color={color} size={size} /> }} />
      <Tabs.Screen name="history" options={{ title: 'Scan history', tabBarIcon: ({ color, size }) => <Ionicons name="time-outline" color={color} size={size} /> }} />
      <Tabs.Screen name="analytics" options={{ title: 'Analytics', tabBarIcon: ({ color, size }) => <Ionicons name="bar-chart-outline" color={color} size={size} /> }} />
      <Tabs.Screen name="admin" options={{ href: isAdmin ? '/admin' : null, title: 'Admin', tabBarIcon: ({ color, size }) => <Ionicons name="settings-outline" color={color} size={size} /> }} />
      <Tabs.Screen name="users" options={{ href: null, title: 'Users', tabBarIcon: ({ color, size }) => <Ionicons name="people-outline" color={color} size={size} /> }} />
    </Tabs>
  );
}
