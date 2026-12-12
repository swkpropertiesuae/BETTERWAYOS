import { useState } from 'react';
import { Alert, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';

import { api } from '@/lib/api';
import { timeAgo } from '@/lib/format';
import { C } from '@/lib/theme';
import type { PbxCdr } from '@/lib/types';
import { useApi } from '@/lib/use-api';
import { Row, Screen, Title } from '@/ui';

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '+', '0', '⌫'];

export default function Phone() {
  const [num, setNum] = useState('');
  const [busy, setBusy] = useState(false);
  const { data, reload } = useApi<{ calls: PbxCdr[] }>('/pbx/calls', { pollMs: 20_000 });

  const press = (k: string) => setNum((n) => (k === '⌫' ? n.slice(0, -1) : n.length < 20 ? n + k : n));
  const dial = async (to: string, name?: string) => {
    if (!to || busy) return;
    setBusy(true);
    try {
      const r = await api<{ message?: string }>('/pbx/call', { body: { to, contactName: name } });
      Alert.alert('Calling', r.message || 'Your phone will ring first, then we connect the client.');
      setNum('');
      reload();
    } catch (e) {
      Alert.alert('Call failed', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen>
      <Title sub="Calls go through the office phone line">Phone</Title>
      <View style={st.pad}>
        <Text style={st.num} numberOfLines={1}>{num || ' '}</Text>
        <View style={st.grid}>
          {KEYS.map((k) => (
            <Pressable key={k} onPress={() => press(k)} style={({ pressed }) => [st.key, pressed && { backgroundColor: C.panel2 }]}>
              <Text style={st.keyText}>{k}</Text>
            </Pressable>
          ))}
        </View>
        <Pressable onPress={() => dial(num)} style={[st.call, (!num || busy) && { opacity: 0.5 }]}><Text style={st.callText}>Call</Text></Pressable>
      </View>
      <Text style={st.section}>Recent calls</Text>
      <FlatList
        data={data?.calls ?? []}
        keyExtractor={(c) => c.id}
        renderItem={({ item }) => {
          const other = item.matchedContactName || item.destinationNumber || item.callerNumber || 'Unknown';
          return (
            <Row
              title={other}
              sub={`${item.direction === 'INBOUND' ? 'Incoming' : 'Outgoing'} · ${item.disposition ?? ''}${item.durationSec ? ` · ${item.durationSec}s` : ''}`}
              right={item.startedAt ? timeAgo(item.startedAt) : undefined}
              onPress={item.vaultLocked ? undefined : () => dial(item.direction === 'INBOUND' ? item.callerNumber ?? '' : item.destinationNumber ?? '', item.matchedContactName)}
            />
          );
        }}
      />
    </Screen>
  );
}

const st = StyleSheet.create({
  pad: { paddingHorizontal: 24, gap: 14 },
  num: { color: C.text, fontSize: 32, fontWeight: '700', textAlign: 'center', letterSpacing: 1 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 12 },
  key: { width: '29%', aspectRatio: 1.9, borderRadius: 18, backgroundColor: C.panel, alignItems: 'center', justifyContent: 'center' },
  keyText: { color: C.text, fontSize: 26, fontWeight: '600' },
  call: { backgroundColor: C.green, borderRadius: 28, paddingVertical: 16, alignItems: 'center' },
  callText: { color: '#fff', fontSize: 18, fontWeight: '800' },
  section: { color: C.muted, fontWeight: '700', paddingHorizontal: 20, paddingTop: 18, paddingBottom: 4 },
});
