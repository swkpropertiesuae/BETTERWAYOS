import { Tabs } from 'expo-router';
import { Text } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { C } from '@/lib/theme';
import { useApi } from '@/lib/use-api';

const icon = (g: string) => ({ focused }: { focused: boolean }) => <Text style={{ fontSize: 22, opacity: focused ? 1 : 0.55 }}>{g}</Text>;

export default function TabsLayout() {
  const insets = useSafeAreaInsets();
  const chat = useApi<{ totalUnread?: number }>('/chat?summary=1', { pollMs: 8_000 });
  const wa = useApi<{ totalUnread?: number }>('/external-lines', { pollMs: 10_000 });
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: C.gold,
        tabBarInactiveTintColor: C.muted,
        tabBarStyle: { backgroundColor: C.panel, borderTopColor: C.line, height: 58 + insets.bottom, paddingTop: 6 },
        tabBarLabelStyle: { fontSize: 11, fontWeight: '700' },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Chats', tabBarIcon: icon('💬'), tabBarBadge: chat.data?.totalUnread || undefined }} />
      <Tabs.Screen name="whatsapp" options={{ title: 'WhatsApp', tabBarIcon: icon('🟢'), tabBarBadge: wa.data?.totalUnread || undefined }} />
      <Tabs.Screen name="phone" options={{ title: 'Phone', tabBarIcon: icon('📞') }} />
      <Tabs.Screen name="leads" options={{ title: 'Leads', tabBarIcon: icon('🗂️') }} />
      <Tabs.Screen name="day" options={{ title: 'My day', tabBarIcon: icon('📝') }} />
    </Tabs>
  );
}
