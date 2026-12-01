import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useState } from 'react';
import { KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, StyleSheet, Switch, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/icon';
import { Button, success, Txt, warn } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { COMPANY } from '@/lib/config';
import { Brand, fontFor, radius, space } from '@/lib/theme';

export default function SignIn() {
  const { signIn, signInWithBiometrics, biometricLabel, biometricEnabled } = useAuth();
  const insets = useSafeAreaInsets();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (!email.trim() || !password) {
      setError('Enter your work email and password.');
      warn();
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await signIn(email, password, remember);
      success();
    } catch (err) {
      setError((err as Error).message);
      warn();
    } finally {
      setBusy(false);
    }
  };

  const bio = async () => {
    setError(null);
    try {
      await signInWithBiometrics();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  return (
    <LinearGradient colors={[Brand.navy, '#0a2a1a', '#071d12']} style={{ flex: 1 }}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView
          contentContainerStyle={[styles.scroll, { paddingTop: insets.top + 56, paddingBottom: insets.bottom + space.xl }]}
          keyboardShouldPersistTaps="handled">
          <Image source={require('@/../assets/brand/logo-on-dark.png')} style={styles.logo} contentFit="contain" accessibilityLabel="Betterway Mortgages" />
          <Txt variant="label" style={{ color: Brand.gold, marginTop: space.xxl }}>
            Betterway OS
          </Txt>
          <Txt variant="display" tone="heroText" style={{ marginTop: space.sm }}>
            Run every mortgage{'\n'}from your pocket.
          </Txt>
          <Txt tone="heroMuted" style={{ marginTop: space.sm }}>
            Approvals, pipeline, team and clients — live from the office.
          </Txt>

          <View style={styles.form}>
            <TextInput
              style={styles.input}
              placeholder="Work email"
              placeholderTextColor="#8fa597"
              autoCapitalize="none"
              autoComplete="email"
              keyboardType="email-address"
              textContentType="username"
              value={email}
              onChangeText={setEmail}
              returnKeyType="next"
            />
            <TextInput
              style={styles.input}
              placeholder="Password"
              placeholderTextColor="#8fa597"
              secureTextEntry
              autoComplete="password"
              textContentType="password"
              value={password}
              onChangeText={setPassword}
              returnKeyType="go"
              onSubmitEditing={submit}
            />
            {biometricLabel ? (
              <View style={styles.rememberRow}>
                <Txt tone="heroMuted" style={{ flex: 1 }}>
                  Quick sign-in with {biometricLabel}
                </Txt>
                <Switch value={remember} onValueChange={setRemember} trackColor={{ true: Brand.emerald }} />
              </View>
            ) : null}
            {error ? (
              <View style={styles.error} accessibilityLiveRegion="polite">
                <Icon name="warning" size={15} color="#ffb4ab" />
                <Txt variant="caption" style={{ color: '#ffb4ab', flex: 1 }}>
                  {error}
                </Txt>
              </View>
            ) : null}
            <Button title="Sign in" kind="gold" loading={busy} onPress={submit} />
            {biometricEnabled && biometricLabel ? (
              <Button title={`Sign in with ${biometricLabel}`} icon="faceid" kind="secondary" color="#ffffff" onPress={bio} style={styles.bioBtn} />
            ) : null}
          </View>

          <View style={{ flex: 1 }} />
          <Pressable onPress={() => Linking.openURL(`https://wa.me/${COMPANY.whatsapp}?text=${encodeURIComponent('Hi, I need help signing in to the Betterway app.')}`)}>
            <Txt variant="caption" tone="heroMuted" style={{ textAlign: 'center', marginTop: space.xxl }}>
              Trouble signing in? WhatsApp the office · {COMPANY.phone}
            </Txt>
          </Pressable>
          <Txt variant="caption" style={{ textAlign: 'center', color: '#6f8a7a', marginTop: space.xs }}>
            {COMPANY.legalName} · {COMPANY.licence}
          </Txt>
        </ScrollView>
      </KeyboardAvoidingView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 1, paddingHorizontal: space.xxl },
  logo: { width: 210, height: 69 },
  form: { marginTop: space.xxl, gap: space.md },
  input: {
    fontFamily: fontFor(400),
    height: 54,
    borderRadius: radius.md,
    paddingHorizontal: space.lg,
    fontSize: 16,
    color: '#fff',
    backgroundColor: 'rgba(255,255,255,0.07)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
  },
  rememberRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: space.xs },
  error: { flexDirection: 'row', gap: space.sm, alignItems: 'center', padding: space.md, borderRadius: radius.md, backgroundColor: 'rgba(255,107,94,0.12)' },
  bioBtn: { backgroundColor: 'rgba(255,255,255,0.08)', borderColor: 'rgba(255,255,255,0.16)' },
});
