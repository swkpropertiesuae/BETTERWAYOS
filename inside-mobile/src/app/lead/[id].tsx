import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { api } from '@/lib/api';
import { C } from '@/lib/theme';
import { LEAD_STAGES, type VaultLead } from '@/lib/types';
import { useApi } from '@/lib/use-api';
import { Button, Chip, Field, Screen } from '@/ui';

export default function LeadDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { data, reload } = useApi<{ leads: VaultLead[] }>('/inside/lead-vault', { pollMs: 30_000 });
  const lead = data?.leads.find((l) => l.id === id);
  const [remark, setRemark] = useState('');
  const [busy, setBusy] = useState(false);

  if (!lead) return <Screen><Text style={{ color: C.muted, padding: 24 }}>Lead not found.</Text></Screen>;

  const patch = async (body: Record<string, unknown>) => {
    setBusy(true);
    try {
      await api('/inside/lead-vault', { method: 'PATCH', body: { id: lead.id, ...body } });
      reload();
    } catch (e) {
      Alert.alert('Not saved', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setBusy(false);
    }
  };
  const call = async () => {
    try {
      const r = await api<{ message?: string }>('/pbx/call', { body: { vaultId: lead.id, caseRef: lead.vaultCode } });
      Alert.alert('Calling', r.message || 'Your phone will ring first, then we connect the client.');
    } catch (e) {
      Alert.alert('Call failed', e instanceof Error ? e.message : 'Try again.');
    }
  };

  return (
    <Screen edges={['top', 'bottom']}>
      <View style={st.head}>
        <Pressable onPress={() => router.back()} hitSlop={12}><Text style={st.back}>‹</Text></Pressable>
        <Text style={st.title} numberOfLines={1}>{lead.displayName}</Text>
      </View>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={{ padding: 20, gap: 22 }} keyboardShouldPersistTaps="handled">
          <View style={st.card}>
            <Text style={st.meta}>{lead.vaultCode} · {lead.borrowerProfile}</Text>
            <Text style={st.phone}>{lead.revealed ? lead.revealedPhone : lead.phoneDisplay}</Text>
            <Text style={st.meta}>{lead.propertyType} · {lead.community} · {lead.loanRangeLabel}</Text>
            {lead.advisorBrief ? <Text style={st.brief}>{lead.advisorBrief}</Text> : null}
          </View>
          <View style={{ flexDirection: 'row', gap: 12 }}>
            <Button label="Call" onPress={call} style={{ flex: 1 }} />
            <Button label="WhatsApp" kind="ghost" onPress={() => router.push({ pathname: '/wa/[key]', params: { key: `vault:${lead.id}`, name: lead.displayName } })} style={{ flex: 1 }} />
          </View>
          <View style={{ gap: 10 }}>
            <Text style={st.section}>Stage</Text>
            <View style={st.chips}>
              {LEAD_STAGES.map((s) => <Chip key={s} label={s} active={lead.stage === s} onPress={() => patch({ stage: s })} />)}
            </View>
          </View>
          <View style={{ gap: 10 }}>
            <Text style={st.section}>Add a remark</Text>
            <Field value={remark} onChangeText={setRemark} multiline placeholder="What was said, what happens next" />
            <Button label="Save remark" busy={busy} onPress={async () => { if (!remark.trim()) return; await patch({ activityNote: remark.trim() }); setRemark(''); }} />
          </View>
          <View style={{ gap: 10 }}>
            <Text style={st.section}>History</Text>
            {[...lead.activityLog].reverse().map((a) => (
              <View key={a.id} style={st.log}>
                <Text style={st.logHead}>{a.actorName} · {a.action}</Text>
                {a.note ? <Text style={st.logNote}>{a.note}</Text> : null}
                <Text style={st.logAt}>{new Date(a.at).toLocaleString('en-GB', { timeZone: 'Asia/Dubai' })}</Text>
              </View>
            ))}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const st = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: C.line },
  back: { color: C.gold, fontSize: 34, lineHeight: 34 },
  title: { color: C.text, fontSize: 18, fontWeight: '800', flex: 1 },
  card: { backgroundColor: C.panel, borderRadius: 20, padding: 20, gap: 8 },
  meta: { color: C.muted, fontSize: 14 },
  phone: { color: C.text, fontSize: 26, fontWeight: '800' },
  brief: { color: C.text, fontSize: 15, marginTop: 6 },
  section: { color: C.gold, fontSize: 13, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 1 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  log: { backgroundColor: C.panel, borderRadius: 14, padding: 14, gap: 4 },
  logHead: { color: C.text, fontWeight: '700' },
  logNote: { color: C.text },
  logAt: { color: C.muted, fontSize: 12 },
});
