import { useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';

import { api } from '@/lib/api';
import { C } from '@/lib/theme';
import { DAY_KINDS, type DayEntry } from '@/lib/types';
import { useApi } from '@/lib/use-api';
import { Button, Chip, Field, Screen, Title } from '@/ui';

export default function Day() {
  const { data, reload, error } = useApi<{ entries: DayEntry[]; today: string }>('/day-log', { pollMs: 60_000 });
  const [kind, setKind] = useState<string>('CALL');
  const [f, setF] = useState({ title: '', contactName: '', contactPhone: '', company: '', context: '' });
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (v: string) => setF((p) => ({ ...p, [k]: v }));

  const save = async () => {
    if (!f.title.trim() && !f.contactName.trim() && !f.context.trim()) return Alert.alert('Add a title, a contact or a note.');
    setBusy(true);
    try {
      await api('/day-log', { body: { kind, ...f } });
      setF({ title: '', contactName: '', contactPhone: '', company: '', context: '' });
      reload();
    } catch (e) {
      Alert.alert('Not saved', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen>
      <Title sub="Briefings, visits, calls, documents and new contacts">My day</Title>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={{ padding: 20, gap: 20 }} keyboardShouldPersistTaps="handled">
          <View style={st.chips}>{DAY_KINDS.map(([k, l]) => <Chip key={k} label={l} active={kind === k} onPress={() => setKind(k)} />)}</View>
          <Field label="What was it" value={f.title} onChangeText={set('title')} />
          <Field label="Contact name" value={f.contactName} onChangeText={set('contactName')} />
          <Field label="Contact number" value={f.contactPhone} onChangeText={set('contactPhone')} keyboardType="phone-pad" />
          <Field label="Company" value={f.company} onChangeText={set('company')} />
          <Field label="Context and next step" value={f.context} onChangeText={set('context')} multiline />
          <Button label="Save to my day" onPress={save} busy={busy} />
          <Text style={st.section}>Today</Text>
          {error ? <Text style={{ color: C.red }}>{error.message}</Text> : null}
          {(data?.entries ?? []).filter((e) => e.date === data?.today).map((e) => (
            <View key={e.id} style={st.card}>
              <Text style={st.cardHead}>{DAY_KINDS.find(([k]) => k === e.kind)?.[1] ?? e.kind}{e.title ? ` · ${e.title}` : ''}</Text>
              {e.contactName || e.contactPhone ? <Text style={st.cardSub}>{[e.contactName, e.contactPhone, e.company].filter(Boolean).join(' · ')}</Text> : null}
              {e.context ? <Text style={st.cardBody}>{e.context}</Text> : null}
            </View>
          ))}
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const st = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  section: { color: C.gold, fontSize: 13, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 1 },
  card: { backgroundColor: C.panel, borderRadius: 16, padding: 16, gap: 4 },
  cardHead: { color: C.text, fontSize: 16, fontWeight: '700' },
  cardSub: { color: C.muted, fontSize: 14 },
  cardBody: { color: C.text, fontSize: 15 },
});
