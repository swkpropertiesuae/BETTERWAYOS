import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';

import { useAuth } from '@/lib/auth';
import { space } from '@/lib/theme';
import { Button, Txt } from './ui';

export function LockScreen() {
  const { unlock, signOut, biometricLabel, user } = useAuth();

  useEffect(() => {
    void unlock();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <LinearGradient colors={['#071e12', '#0d3520', '#134a2d']} style={StyleSheet.absoluteFill}>
      <View style={styles.wrap}>
        <Image source={require('@/../assets/brand/mark.png')} style={{ width: 84, height: 92 }} contentFit="contain" />
        <Txt variant="title" tone="heroText" style={{ marginTop: space.xl }}>
          Welcome back{user ? `, ${user.name.split(' ')[0]}` : ''}
        </Txt>
        <Txt tone="heroMuted" style={{ marginTop: space.xs }}>
          Betterway is locked to keep client data private.
        </Txt>
        <Button title={`Unlock with ${biometricLabel ?? 'passcode'}`} icon="faceid" kind="primary" onPress={() => void unlock()} style={{ marginTop: space.xxl, alignSelf: 'stretch' }} />
        <Button title="Sign out" kind="ghost" color="#b9d4c3" onPress={() => void signOut()} style={{ marginTop: space.sm }} />
      </View>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xxl },
});
