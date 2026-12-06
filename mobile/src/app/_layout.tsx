import { useFonts } from 'expo-font';
import * as Notifications from 'expo-notifications';
import { DarkTheme, DefaultTheme, router, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';

import { LockScreen, PrivacyCover } from '@/components/lock-screen';
import { api } from '@/lib/api';
import { AuthProvider, useAuth } from '@/lib/auth';
import { CHAT_READ, CHAT_REPLY, isActiveThread } from '@/lib/chat-notify'; // also registers the chat reply task
import '@/lib/geofence'; // registers the background geofence task before the OS can fire it
import {
  mapWebHrefToNativeRoute,
  registerDeviceForPushNotifications,
  syncLiveNotificationsAndBadge,
  unregisterDevicePushToken,
} from '@/lib/notifications-engine';
import { OwnerConfigProvider } from '@/lib/owner-config';
import { FONT_FILES, useTheme } from '@/lib/theme';

SplashScreen.preventAutoHideAsync().catch(() => {});

// Notifications are native-only; the web build is a UI preview.
const useLastNotificationResponse = Platform.OS === 'web' ? () => null : Notifications.useLastNotificationResponse;
if (Platform.OS !== 'web') {
  Notifications.setNotificationHandler({
    handleNotification: async (n) => {
      // No banner or sound for messages in the chat already on screen.
      const inOpenChat = isActiveThread(n.request.content.data?.channel);
      return {
        shouldShowBanner: !inOpenChat,
        shouldShowList: !inOpenChat,
        shouldPlaySound: !inOpenChat,
        shouldSetBadge: true,
      };
    },
  });
}

function Gate() {
  const { status, locked } = useAuth();
  const t = useTheme();
  const [fontsLoaded, fontError] = useFonts(FONT_FILES);
  const fontsReady = fontsLoaded || Boolean(fontError);

  useEffect(() => {
    if (status !== 'loading' && fontsReady) SplashScreen.hideAsync().catch(() => {});
  }, [status, fontsReady]);

  // Register Expo Push token, native channels & interactive categories on sign-in, and keep badge live
  useEffect(() => {
    if (status !== 'signedIn') {
      void unregisterDevicePushToken();
      return;
    }
    void registerDeviceForPushNotifications();
    void syncLiveNotificationsAndBadge();

    const timer = setInterval(() => {
      void syncLiveNotificationsAndBadge();
    }, 30_000);

    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        void syncLiveNotificationsAndBadge();
      }
    });

    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, [status]);

  // Handle taps & interactive notification action buttons (Open Case Desk, Review Approval, Scan QR, Mark Read)
  const lastResponse = useLastNotificationResponse();
  useEffect(() => {
    if (!lastResponse || status !== 'signedIn' || locked) return;
    const actionId = lastResponse.actionIdentifier;
    if (actionId === CHAT_REPLY || actionId === CHAT_READ) return; // handled in chat-notify without opening the app
    if (actionId === 'MARK_READ') {
      void api('/notifications', { body: {} }).catch(() => {});
      if (Platform.OS !== 'web') void Notifications.setBadgeCountAsync(0).catch(() => {});
      return;
    }
    if (actionId === 'OPEN_CHECKIN') {
      router.push('/check-in' as never);
      return;
    }
    if (actionId === 'OPEN_APPROVALS') {
      router.push('/approvals' as never);
      return;
    }
    const rawUrl = lastResponse.notification.request.content.data?.url;
    if (typeof rawUrl === 'string') {
      const target = mapWebHrefToNativeRoute(rawUrl);
      router.push(target as never);
    }
  }, [lastResponse, status, locked]);

  if (status === 'loading' || !fontsReady) return null;

  const base = t.scheme === 'dark' ? DarkTheme : DefaultTheme;
  const navTheme = {
    ...base,
    colors: { ...base.colors, background: t.bg, card: t.surface, text: t.text, border: t.border, primary: t.primary },
  };

  return (
    <ThemeProvider value={navTheme}>
      <StatusBar style={t.scheme === 'dark' ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Protected guard={status === 'signedIn'}>
          <Stack.Screen name="(app)" />
        </Stack.Protected>
        <Stack.Protected guard={status !== 'signedIn'}>
          <Stack.Screen name="sign-in" options={{ animation: 'fade' }} />
        </Stack.Protected>
      </Stack>
      {status === 'signedIn' && locked ? <LockScreen /> : null}
      {status === 'signedIn' && Platform.OS !== 'web' ? <PrivacyCover /> : null}
    </ThemeProvider>
  );
}

export default function RootLayout() {
  return (
    <AuthProvider>
      <OwnerConfigProvider>
        <Gate />
      </OwnerConfigProvider>
    </AuthProvider>
  );
}
