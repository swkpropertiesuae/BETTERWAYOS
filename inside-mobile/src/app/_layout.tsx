import { Stack, useRouter, useSegments } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AuthProvider, useAuth } from '@/lib/auth';
import { C } from '@/lib/theme';

void SplashScreen.preventAutoHideAsync();

function Gate() {
  const { status } = useAuth();
  const segments = useSegments();
  const router = useRouter();

  useEffect(() => {
    if (status === 'loading') return;
    void SplashScreen.hideAsync();
    const onSignIn = segments[0] === 'sign-in';
    if (status === 'signedOut' && !onSignIn) router.replace('/sign-in');
    if (status === 'signedIn' && onSignIn) router.replace('/');
  }, [status, segments, router]);

  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: C.navy } }} />;
}

export default function Root() {
  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      <AuthProvider>
        <Gate />
      </AuthProvider>
    </SafeAreaProvider>
  );
}
