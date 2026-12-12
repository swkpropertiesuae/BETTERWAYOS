import { useRouter } from 'expo-router';
import { useCallback, useMemo } from 'react';
import { FlatList, Pressable, RefreshControl, Text, View } from 'react-native';

import { CHANNELS } from '@/lib/channels';
import { timeAgo } from '@/lib/format';
import { useLive } from '@/lib/live';
import { C } from '@/lib/theme';
import type { ChannelSummary } from '@/lib/types';
import { useApi } from '@/lib/use-api';
import { Empty, Row, Screen, Title } from '@/ui';

export default function Chats() {
  const router = useRouter();
  const { data, refreshing, refresh, reload } = useApi<{ channels: Record<string, ChannelSummary> }>('/chat?summary=1', { pollMs: 8_000 });
  useLive(useCallback((e) => { if (e.event === 'chat' || e.event === 'receipt') reload(); }, [reload]));

  const rows = useMemo(() => {
    const map = data?.channels ?? {};
    const ids = new Set<string>([...CHANNELS.map((c) => c.id), ...Object.keys(map)]);
    return [...ids]
      .filter((id) => id !== 'owners-private' || map[id])
      .map((id) => ({ id, label: CHANNELS.find((c) => c.id === id)?.label ?? (id.startsWith('dm:') ? 'Direct message' : id.replace(/^grp:/, 'Group ')), info: map[id] }))
      .sort((a, b) => (b.info?.created_at ?? '').localeCompare(a.info?.created_at ?? ''));
  }, [data]);

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingRight: 20 }}>
        <Title sub="Team channels and direct messages">Chats</Title>
        <Pressable onPress={() => router.push('/team')} hitSlop={10}><Text style={{ color: C.gold, fontWeight: '800', fontSize: 15 }}>Team ›</Text></Pressable>
      </View>
      <FlatList
        data={rows}
        keyExtractor={(r) => r.id}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={C.gold} />}
        ListEmptyComponent={<Empty text="No chats yet." />}
        renderItem={({ item }) => (
          <Row
            title={item.label}
            sub={item.info ? `${item.info.sender_name}: ${item.info.body}` : 'No messages yet'}
            right={item.info ? timeAgo(item.info.created_at) : undefined}
            badge={item.info?.unread}
            onPress={() => router.push({ pathname: '/thread/[channel]', params: { channel: item.id, title: item.label } })}
          />
        )}
      />
    </Screen>
  );
}
