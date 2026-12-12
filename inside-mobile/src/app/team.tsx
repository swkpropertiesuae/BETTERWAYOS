import { useLocalSearchParams, useRouter } from 'expo-router';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { Alert } from 'react-native';

import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { dmChannel } from '@/lib/channels';
import { C } from '@/lib/theme';
import type { TeamMember } from '@/lib/types';
import { useApi } from '@/lib/use-api';
import { Avatar, Empty, Screen } from '@/ui';

export default function Team() {
  const router = useRouter();
  const { user } = useAuth();
  useLocalSearchParams();
  const { data } = useApi<{ teamTaskSummary: TeamMember[] }>('/dashboard/overview', { pollMs: 60_000 });
  const people = (data?.teamTaskSummary ?? []).filter((m) => m.userId !== user?.id);

  const call = async (m: TeamMember, video: boolean) => {
    try {
      const r = await api<{ call: { id: string } }>('/calls', { body: { action: 'start', calleeId: m.userId, video } });
      router.push({ pathname: '/call/[id]', params: { id: r.call.id } });
    } catch (e) {
      Alert.alert('Call failed', e instanceof Error ? e.message : 'Try again.');
    }
  };

  return (
    <Screen edges={['top', 'bottom']}>
      <View style={st.head}>
        <Pressable onPress={() => router.back()} hitSlop={12}><Text style={st.back}>‹</Text></Pressable>
        <Text style={st.title}>Team</Text>
      </View>
      <FlatList
        data={people}
        keyExtractor={(m) => m.userId}
        ListEmptyComponent={<Empty text="No team members to show." />}
        renderItem={({ item }) => (
          <View style={st.row}>
            <Pressable style={st.who} onPress={() => user && router.push({ pathname: '/thread/[channel]', params: { channel: dmChannel(user.id, item.userId), title: item.name } })}>
              <Avatar name={item.name} />
              <View style={{ flex: 1 }}>
                <Text style={st.name} numberOfLines={1}>{item.name}</Text>
                {item.designation ? <Text style={st.sub} numberOfLines={1}>{item.designation}</Text> : null}
              </View>
            </Pressable>
            <Pressable onPress={() => call(item, false)} hitSlop={8}><Text style={st.ico}>📞</Text></Pressable>
            <Pressable onPress={() => call(item, true)} hitSlop={8}><Text style={st.ico}>🎥</Text></Pressable>
          </View>
        )}
      />
    </Screen>
  );
}

const st = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
  back: { color: C.gold, fontSize: 34, lineHeight: 34 },
  title: { color: C.text, fontSize: 24, fontWeight: '800' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 18, paddingHorizontal: 20, paddingVertical: 12 },
  who: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 14 },
  name: { color: C.text, fontSize: 17, fontWeight: '700' },
  sub: { color: C.muted, fontSize: 14 },
  ico: { fontSize: 26 },
});
