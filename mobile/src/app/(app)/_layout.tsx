import { Stack } from 'expo-router';

import { useTheme } from '@/lib/theme';

export default function AppLayout() {
  const t = useTheme();
  const sheet = { presentation: 'formSheet' as const, sheetGrabberVisible: true, sheetAllowedDetents: [0.75, 1] as number[], headerShown: false };
  return (
    <Stack
      screenOptions={{
        headerTintColor: t.primary,
        headerStyle: { backgroundColor: t.bg },
        headerTitleStyle: { color: t.text, fontWeight: '700' },
        headerShadowVisible: false,
        headerBackButtonDisplayMode: 'minimal',
        contentStyle: { backgroundColor: t.bg },
      }}>
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="case/[id]" options={{ title: 'Case' }} />
      <Stack.Screen name="staff/[id]" options={{ title: '' }} />
      <Stack.Screen name="thread/[channel]" options={{ title: '' }} />
      <Stack.Screen name="approval/[id]" options={sheet} />
      <Stack.Screen name="new-task" options={sheet} />
      <Stack.Screen name="new-lead" options={sheet} />
      <Stack.Screen name="day-close" options={sheet} />
      <Stack.Screen name="bio-setup" options={{ ...sheet, sheetAllowedDetents: [0.5] }} />
      <Stack.Screen name="advance" options={{ ...sheet, sheetAllowedDetents: [0.6, 1] }} />
      <Stack.Screen name="check-in" options={{ presentation: 'fullScreenModal', headerShown: false }} />
      <Stack.Screen name="notifications" options={{ title: 'Notifications' }} />
      <Stack.Screen name="calculator" options={{ title: 'Quick quote' }} />
      <Stack.Screen name="profile" options={{ title: 'Profile' }} />
      <Stack.Screen name="all-tasks" options={{ title: 'Team tasks' }} />
    </Stack>
  );
}
