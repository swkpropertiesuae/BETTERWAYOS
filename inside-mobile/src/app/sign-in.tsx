import { useState } from 'react';
import { Image, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';

import { useAuth } from '@/lib/auth';
import { C } from '@/lib/theme';
import { Button, Field, Screen } from '@/ui';

export default function SignIn() {
  const { signIn } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async () => {
    setBusy(true);
    setError('');
    try {
      await signIn(email, password);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Sign in failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen edges={['top', 'bottom']}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={st.wrap} keyboardShouldPersistTaps="handled">
          <View style={st.brand}>
            <Image source={require('../../assets/icon.png')} style={st.logo} />
            <Text style={st.name}>Betterway Inside</Text>
            <Text style={st.tag}>Chats, WhatsApp and calls in one place</Text>
          </View>
          <View style={{ gap: 16 }}>
            <Field label="Work email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" />
            <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry autoComplete="password" />
            {error ? <Text style={st.error}>{error}</Text> : null}
            <Button label="Sign in" onPress={submit} busy={busy} />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const st = StyleSheet.create({
  wrap: { flexGrow: 1, justifyContent: 'center', padding: 28, gap: 40 },
  brand: { alignItems: 'center', gap: 10 },
  logo: { width: 96, height: 96, borderRadius: 24 },
  name: { color: C.text, fontSize: 28, fontWeight: '800' },
  tag: { color: C.muted, fontSize: 15 },
  error: { color: C.red, fontSize: 14 },
});
