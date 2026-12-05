import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/icon';
import { Button, Row, success, Txt, warn } from '@/components/ui';
import { pingServerUrl, setPreferredServerUrl } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import {
  COMPANY,
  CUSTOM_DOMAIN_API_URL,
  getActiveApiBaseUrl,
  LIVE_API_BASE_URL,
  subscribeApiBaseUrl,
} from '@/lib/config';
import { radius, space, useTheme } from '@/lib/theme';

type AuthMode = 'signin' | 'request';

export default function SignIn() {
  const t = useTheme();
  const { signIn, signInWithBiometrics, biometricLabel, biometricEnabled } = useAuth();
  const insets = useSafeAreaInsets();
  const [mode, setMode] = useState<AuthMode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [remember, setRemember] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Server endpoint switcher (defaults to live production; supports custom Cloudflare/AWS domain anytime)
  const [serverUrl, setServerUrl] = useState(() => getActiveApiBaseUrl());
  const [showServerPanel, setShowServerPanel] = useState(false);
  const [customServerInput, setCustomServerInput] = useState(() => getActiveApiBaseUrl());
  const [pingStatus, setPingStatus] = useState<{ ok: boolean; detail: string } | null>(null);
  const [pingBusy, setPingBusy] = useState(false);

  useEffect(() => {
    return subscribeApiBaseUrl((next) => {
      setServerUrl(next);
      setCustomServerInput(next);
    });
  }, []);

  const applyServer = async (target: string) => {
    setPingBusy(true);
    setPingStatus(null);
    setError(null);
    try {
      const clean = await setPreferredServerUrl(target);
      setServerUrl(clean);
      setCustomServerInput(clean);
      const res = await pingServerUrl(clean);
      setPingStatus({ ok: res.ok, detail: res.detail });
      if (res.ok) success();
      else warn();
    } catch (err) {
      setPingStatus({ ok: false, detail: (err as Error).message });
      warn();
    } finally {
      setPingBusy(false);
    }
  };

  // Request seat form state (honest mailto handoff to Warda & Shabib — identical to web /login)
  const [reqName, setReqName] = useState('');
  const [reqEmail, setReqEmail] = useState('');
  const [reqRole, setReqRole] = useState('Mortgage Advisor');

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

  const openSeatRequest = () => {
    if (!reqName.trim() || !reqEmail.trim()) {
      setError('Enter your full name and work email to request a seat.');
      warn();
      return;
    }
    setError(null);
    const subject = `Betterway OS Seat Request — ${reqName.trim()} (${reqRole})`;
    const body = [
      'Dear Warda Kapadia & Shabib Siraj,',
      '',
      'Please provision a Betterway Mortgages OS seat with the details below:',
      `Full Name: ${reqName.trim()}`,
      `Work Email: ${reqEmail.trim()}`,
      `Requested Role: ${reqRole}`,
    ].join('\n');
    const url = `mailto:warda@betterwaymortgages.com,shabib@betterwaymortgages.com?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    void Linking.openURL(url);
    success();
  };

  const isDark = t.scheme === 'dark';

  return (
    <View style={{ flex: 1, backgroundColor: isDark ? '#0c1714' : '#f5faf8' }}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView
          contentContainerStyle={[
            styles.scroll,
            { paddingTop: insets.top + 24, paddingBottom: insets.bottom + space.xl },
          ]}
          keyboardShouldPersistTaps="handled">
          {/* Clean Top Brand Header + Live UAE Pill */}
          <Row style={{ justifyContent: 'space-between', alignItems: 'center' }}>
            <Image
              source={
                isDark
                  ? require('@/../assets/brand/logo-on-dark.png')
                  : require('@/../assets/brand/logo-on-light.png')
              }
              style={styles.logo}
              contentFit="contain"
              accessibilityLabel="Betterway Mortgages"
            />
            <View
              style={[
                styles.livePill,
                {
                  backgroundColor: isDark ? 'rgba(27,148,116,0.22)' : '#e6f4ef',
                  borderColor: isDark ? 'rgba(82,184,154,0.3)' : 'rgba(27,148,116,0.2)',
                },
              ]}>
              <View style={styles.liveDot} />
              <Text style={[styles.livePillText, { color: isDark ? '#8ae0c4' : '#136e56' }]}>
                MortgageUAE
              </Text>
            </View>
          </Row>

          {/* Clean Light Editorial Headline */}
          <View style={{ marginTop: space.lg }}>
            <Txt variant="label" style={{ color: '#1b9474' }}>
              Dubai Mortgage Advisory
            </Txt>
            <Txt variant="display" style={{ marginTop: 6, lineHeight: 35, color: isDark ? '#eef7f4' : '#0f2921' }}>
              UAE mortgage desk,{'\n'}engineered for clarity.
            </Txt>
            <Txt variant="caption" tone="muted" style={{ marginTop: 6 }}>
              Unified tasks, 12-step pipeline, all-format uploads &amp; Owner governance.
            </Txt>
          </View>

          {/* Glossy Crystal-Glass Auth Card */}
          <View
            style={[
              styles.card,
              {
                backgroundColor: isDark ? 'rgba(20,34,29,0.94)' : 'rgba(255,255,255,0.94)',
                borderColor: isDark ? 'rgba(130,204,180,0.2)' : 'rgba(255,255,255,0.98)',
              },
            ]}>
            {/* Glossy top accent ribbon */}
            <View style={styles.glossBar} />

            {/* Pill Mode Switcher */}
            <View
              style={[
                styles.switcher,
                {
                  backgroundColor: isDark ? '#101d19' : '#edf5f2',
                  borderColor: isDark ? 'rgba(130,204,180,0.16)' : 'rgba(27,148,116,0.16)',
                },
              ]}>
              {(
                [
                  { id: 'signin', label: 'Staff Sign In' },
                  { id: 'request', label: 'Register / Seat' },
                ] as const
              ).map((tab) => {
                const active = mode === tab.id;
                return (
                  <Pressable
                    key={tab.id}
                    onPress={() => {
                      setMode(tab.id);
                      setError(null);
                    }}
                    style={[
                      styles.switchBtn,
                      active && { backgroundColor: t.primary },
                    ]}>
                    <Text
                      style={[
                        styles.switchText,
                        { color: active ? '#ffffff' : t.textMuted },
                      ]}>
                      {tab.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {mode === 'signin' ? (
              <View style={{ gap: space.md, marginTop: space.lg }}>
                <View>
                  <Txt variant="title">Welcome back</Txt>
                  <Txt variant="caption" tone="muted" style={{ marginTop: 2 }}>
                    Sign in with your Betterway work account.
                  </Txt>
                </View>

                <View style={[styles.inputWrap, { backgroundColor: isDark ? '#12201b' : '#ffffff', borderColor: t.border }]}>
                  <Icon name="mail" size={17} color={t.textFaint} />
                  <TextInput
                    style={[styles.input, { color: t.text }]}
                    placeholder="name@betterwaymortgages.com"
                    placeholderTextColor={t.textFaint}
                    autoCapitalize="none"
                    autoComplete="email"
                    keyboardType="email-address"
                    textContentType="username"
                    value={email}
                    onChangeText={setEmail}
                    returnKeyType="next"
                  />
                </View>

                <View style={[styles.inputWrap, { backgroundColor: isDark ? '#12201b' : '#ffffff', borderColor: t.border }]}>
                  <Icon name="lock" size={17} color={t.textFaint} />
                  <TextInput
                    style={[styles.input, { color: t.text }]}
                    placeholder="Password"
                    placeholderTextColor={t.textFaint}
                    secureTextEntry={!showPw}
                    autoComplete="password"
                    textContentType="password"
                    value={password}
                    onChangeText={setPassword}
                    returnKeyType="go"
                    onSubmitEditing={submit}
                  />
                  <Pressable
                    onPress={() => setShowPw((v) => !v)}
                    hitSlop={10}
                    accessibilityLabel={showPw ? 'Hide password' : 'Show password'}>
                    <Icon name={showPw ? 'eyeOff' : 'eye'} size={18} color={t.textMuted} />
                  </Pressable>
                </View>

                {biometricLabel ? (
                  <View style={styles.rememberRow}>
                    <Txt variant="caption" tone="muted" style={{ flex: 1 }}>
                      Quick sign-in with {biometricLabel}
                    </Txt>
                    <Switch value={remember} onValueChange={setRemember} trackColor={{ true: t.primary }} />
                  </View>
                ) : null}

                {error ? (
                  <View style={[styles.error, { backgroundColor: `${t.danger}16`, borderColor: `${t.danger}38` }]} accessibilityLiveRegion="polite">
                    <Icon name="warning" size={15} color={t.danger} />
                    <Txt variant="caption" style={{ color: t.danger, flex: 1 }}>
                      {error}
                    </Txt>
                  </View>
                ) : null}

                <Button title="Open Betterway OS" icon="arrow" kind="primary" loading={busy} onPress={submit} />

                {biometricEnabled && biometricLabel ? (
                  <Button
                    title={`Sign in with ${biometricLabel}`}
                    icon="faceid"
                    kind="secondary"
                    onPress={bio}
                  />
                ) : null}

                <Button
                  title="Explore 16-Scenario Demo Account"
                  icon="globe"
                  kind="secondary"
                  onPress={async () => {
                    setBusy(true);
                    setError(null);
                    try {
                      await signIn('demo@betterwaymortgages.com', 'BetterwayDemo@2026', false);
                      success();
                    } catch (err) {
                      setError((err as Error).message);
                      warn();
                    } finally {
                      setBusy(false);
                    }
                  }}
                />
              </View>
            ) : (
              <View style={{ gap: space.md, marginTop: space.lg }}>
                <View>
                  <Txt variant="title">Register for a staff seat</Txt>
                  <Txt variant="caption" tone="muted" style={{ marginTop: 2 }}>
                    Seats are provisioned directly by Warda Kapadia &amp; Shabib Siraj.
                  </Txt>
                </View>

                <View style={[styles.inputWrap, { backgroundColor: isDark ? '#12201b' : '#ffffff', borderColor: t.border }]}>
                  <Icon name="me" size={17} color={t.textFaint} />
                  <TextInput
                    style={[styles.input, { color: t.text }]}
                    placeholder="Full Name *"
                    placeholderTextColor={t.textFaint}
                    value={reqName}
                    onChangeText={setReqName}
                  />
                </View>

                <View style={[styles.inputWrap, { backgroundColor: isDark ? '#12201b' : '#ffffff', borderColor: t.border }]}>
                  <Icon name="mail" size={17} color={t.textFaint} />
                  <TextInput
                    style={[styles.input, { color: t.text }]}
                    placeholder="Work Email (@betterwaymortgages.com) *"
                    placeholderTextColor={t.textFaint}
                    autoCapitalize="none"
                    keyboardType="email-address"
                    value={reqEmail}
                    onChangeText={setReqEmail}
                  />
                </View>

                <Row style={{ gap: 6, flexWrap: 'wrap' }}>
                  {['Mortgage Advisor', 'Loan Coordinator', 'RERA Partner', 'Operations'].map((r) => {
                    const active = reqRole === r;
                    return (
                      <Pressable
                        key={r}
                        onPress={() => setReqRole(r)}
                        style={[
                          styles.rolePill,
                          {
                            backgroundColor: active ? t.primary : t.surfaceAlt,
                            borderColor: active ? t.primary : t.border,
                          },
                        ]}>
                        <Text style={{ fontSize: 12, fontWeight: '600', color: active ? '#fff' : t.textMuted }}>{r}</Text>
                      </Pressable>
                    );
                  })}
                </Row>

                {error ? (
                  <View style={[styles.error, { backgroundColor: `${t.danger}16`, borderColor: `${t.danger}38` }]} accessibilityLiveRegion="polite">
                    <Icon name="warning" size={15} color={t.danger} />
                    <Txt variant="caption" style={{ color: t.danger, flex: 1 }}>
                      {error}
                    </Txt>
                  </View>
                ) : null}

                <Button title="Email Seat Request to Owners" icon="mail" kind="primary" onPress={openSeatRequest} />
              </View>
            )}
          </View>

          <View style={{ flex: 1, minHeight: 16 }} />

          <View style={{ marginTop: space.md, alignItems: 'center' }}>
            <Pressable
              onPress={() => setShowServerPanel((v) => !v)}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 6,
                paddingHorizontal: 12,
                paddingVertical: 6,
                borderRadius: radius.pill,
                backgroundColor: isDark ? 'rgba(20,34,29,0.72)' : 'rgba(255,255,255,0.8)',
                borderWidth: 1,
                borderColor: t.border,
              }}>
              <View style={[styles.liveDot, { backgroundColor: pingStatus && !pingStatus.ok ? t.danger : '#1b9474' }]} />
              <Text style={{ fontSize: 11, fontWeight: '600', color: t.textMuted }}>
                Server: {serverUrl.replace(/^https?:\/\//, '')} · {showServerPanel ? 'Hide' : 'Switch'}
              </Text>
            </Pressable>

            {showServerPanel ? (
              <View
                style={{
                  width: '100%',
                  marginTop: space.sm,
                  padding: space.md,
                  borderRadius: radius.lg,
                  backgroundColor: isDark ? 'rgba(20,34,29,0.92)' : 'rgba(255,255,255,0.96)',
                  borderWidth: 1,
                  borderColor: t.border,
                  gap: space.sm,
                }}>
                <Txt variant="label" tone="muted">
                  Betterway OS Server Endpoint
                </Txt>
                <Row style={{ gap: 6, flexWrap: 'wrap' }}>
                  {[
                    { label: 'Live Cloud (Default)', url: LIVE_API_BASE_URL },
                    { label: 'os.betterwaymortgages.com', url: CUSTOM_DOMAIN_API_URL },
                  ].map((opt) => {
                    const active = serverUrl === opt.url;
                    return (
                      <Pressable
                        key={opt.url}
                        onPress={() => void applyServer(opt.url)}
                        style={[
                          styles.rolePill,
                          {
                            backgroundColor: active ? t.primary : t.surfaceAlt,
                            borderColor: active ? t.primary : t.border,
                          },
                        ]}>
                        <Text style={{ fontSize: 11, fontWeight: '600', color: active ? '#fff' : t.textMuted }}>
                          {opt.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </Row>
                <View style={[styles.inputWrap, { height: 42, backgroundColor: isDark ? '#12201b' : '#ffffff', borderColor: t.border }]}>
                  <Icon name="globe" size={15} color={t.textFaint} />
                  <TextInput
                    style={[styles.input, { fontSize: 13, color: t.text }]}
                    placeholder="https://betterwayos.vercel.app"
                    placeholderTextColor={t.textFaint}
                    autoCapitalize="none"
                    autoCorrect={false}
                    keyboardType="url"
                    value={customServerInput}
                    onChangeText={setCustomServerInput}
                  />
                </View>
                <Button
                  title={pingBusy ? 'Checking server…' : 'Save & Test Connection'}
                  icon="check"
                  kind="secondary"
                  loading={pingBusy}
                  onPress={() => void applyServer(customServerInput)}
                />
                {pingStatus ? (
                  <Txt variant="caption" style={{ color: pingStatus.ok ? t.success : t.danger, textAlign: 'center' }}>
                    {pingStatus.detail}
                  </Txt>
                ) : null}
              </View>
            ) : null}
          </View>

          <Pressable
            onPress={() =>
              Linking.openURL(
                `https://wa.me/${COMPANY.whatsapp}?text=${encodeURIComponent('Hi, I need help signing in to the Betterway app.')}`,
              )
            }>
            <Txt variant="caption" tone="muted" style={{ textAlign: 'center', marginTop: space.lg }}>
              Trouble signing in? WhatsApp the office · {COMPANY.phone}
            </Txt>
          </Pressable>
          <Txt variant="caption" tone="faint" style={{ textAlign: 'center', marginTop: 4 }}>
            {COMPANY.legalName} · {COMPANY.licence}
          </Txt>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 1, paddingHorizontal: space.xl },
  logo: { width: 170, height: 50 },
  livePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  liveDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#1b9474' },
  livePillText: { fontSize: 11, fontWeight: '700', letterSpacing: 0.4 },
  card: {
    marginTop: space.lg,
    borderRadius: 28,
    padding: space.xl,
    borderWidth: 1.5,
    overflow: 'hidden',
    shadowColor: '#165a48',
    shadowOpacity: 0.14,
    shadowRadius: 26,
    shadowOffset: { width: 0, height: 14 },
    elevation: 5,
  },
  glossBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 3,
    backgroundColor: '#1b9474',
  },
  switcher: {
    flexDirection: 'row',
    borderRadius: radius.pill,
    padding: 4,
    borderWidth: 1,
  },
  switchBtn: {
    flex: 1,
    height: 38,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  switchText: { fontSize: 13, fontWeight: '700' },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    height: 50,
    borderRadius: radius.pill,
    paddingHorizontal: space.lg,
    borderWidth: 1,
  },
  input: { flex: 1, fontSize: 15, height: '100%' },
  rememberRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 2 },
  error: {
    flexDirection: 'row',
    gap: space.sm,
    alignItems: 'center',
    padding: space.md,
    borderRadius: radius.md,
    borderWidth: 1,
  },
  rolePill: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
});
