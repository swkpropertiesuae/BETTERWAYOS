import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { FlatList, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useLive } from '@/lib/live';
import { C } from '@/lib/theme';
import type { ChatMessage } from '@/lib/types';
import { useApi } from '@/lib/use-api';
import { Screen } from '@/ui';

const hhmm = (iso: string) => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Dubai' });

export default function Thread() {
  const { channel, title } = useLocalSearchParams<{ channel: string; title?: string }>();
  const router = useRouter();
  const { user } = useAuth();
  const { data, reload } = useApi<{ messages: ChatMessage[] }>(`/chat?channel=${encodeURIComponent(channel)}`, { pollMs: 5_000 });
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  useLive(useCallback((e) => { if ((e.event === 'chat' || e.event === 'receipt') && (!e.channel || e.channel === channel)) reload(); }, [channel, reload]));
  useEffect(() => { void api('/chat/state', { body: { channel, read: true } }).catch(() => undefined); }, [channel, data?.messages?.length]);

  const send = async () => {
    const body = text.trim();
    if (!body || sending) return;
    setSending(true);
    try {
      await api('/chat', { body: { channel, body, messageKind: 'TEXT' } });
      setText('');
      reload();
    } finally {
      setSending(false);
    }
  };

  const msgs = [...(data?.messages ?? [])].reverse();
  return (
    <Screen edges={['top', 'bottom']}>
      <View style={st.head}>
        <Pressable onPress={() => router.back()} hitSlop={12}><Text style={st.back}>‹</Text></Pressable>
        <Text style={st.headTitle} numberOfLines={1}>{title || channel}</Text>
      </View>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <FlatList
          inverted
          data={msgs}
          keyExtractor={(m) => m.id}
          contentContainerStyle={{ padding: 16, gap: 10 }}
          renderItem={({ item }) => {
            const mine = item.sender_id === user?.id;
            return (
              <View style={[st.bubble, mine ? st.mine : st.other]}>
                {!mine ? <Text style={st.who}>{item.sender_name}</Text> : null}
                <Text style={st.body}>{item.body}</Text>
                <Text style={st.time}>{hhmm(item.created_at)}</Text>
              </View>
            );
          }}
        />
        <View style={st.composer}>
          <TextInput style={st.input} value={text} onChangeText={setText} placeholder="Message" placeholderTextColor={C.muted} multiline />
          <Pressable onPress={send} style={[st.send, (!text.trim() || sending) && { opacity: 0.4 }]}><Text style={st.sendText}>Send</Text></Pressable>
        </View>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const st = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: C.line },
  back: { color: C.gold, fontSize: 34, lineHeight: 34 },
  headTitle: { color: C.text, fontSize: 18, fontWeight: '800', flex: 1 },
  bubble: { maxWidth: '82%', borderRadius: 18, paddingHorizontal: 14, paddingVertical: 10, gap: 3 },
  mine: { alignSelf: 'flex-end', backgroundColor: C.bubbleMine },
  other: { alignSelf: 'flex-start', backgroundColor: C.bubbleOther },
  who: { color: C.gold, fontSize: 12, fontWeight: '700' },
  body: { color: C.text, fontSize: 16 },
  time: { color: '#ffffff99', fontSize: 11, alignSelf: 'flex-end' },
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: 10, padding: 12, borderTopWidth: 1, borderTopColor: C.line },
  input: { flex: 1, maxHeight: 120, backgroundColor: C.panel, color: C.text, borderRadius: 20, paddingHorizontal: 16, paddingVertical: 12, fontSize: 16 },
  send: { backgroundColor: C.gold, borderRadius: 20, paddingHorizontal: 18, paddingVertical: 13 },
  sendText: { color: C.navy, fontWeight: '800' },
});
