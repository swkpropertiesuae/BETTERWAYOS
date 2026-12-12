import { useRouter } from 'expo-router';
import { useCallback } from 'react';
import { FlatList, RefreshControl } from 'react-native';

import { timeAgo } from '@/lib/format';
import { useLive } from '@/lib/live';
import { C } from '@/lib/theme';
import type { ExternalThread } from '@/lib/types';
import { useApi } from '@/lib/use-api';
import { Empty, Row, Screen, Title } from '@/ui';

export default function WhatsApp() {
  const router = useRouter();
  const { data, refreshing, refresh, reload, error } = useApi<{ threads: ExternalThread[] }>('/external-lines', { pollMs: 10_000 });
  useLive(useCallback((e) => { if (e.event === 'data' || e.event === 'chat') reload(); }, [reload]));
  return (
    <Screen>
      <Title sub="Client WhatsApp and SMS conversations">WhatsApp</Title>
      <FlatList
        data={data?.threads ?? []}
        keyExtractor={(t) => t.phoneKey}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={C.gold} />}
        ListEmptyComponent={<Empty text={error ? error.message : 'No client conversations yet.'} />}
        renderItem={({ item }) => (
          <Row
            title={item.displayName}
            sub={item.lastMessagePreview}
            right={timeAgo(item.lastMessageAt)}
            badge={item.unreadCount}
            onPress={() => router.push({ pathname: '/wa/[key]', params: { key: item.phoneKey, name: item.displayName } })}
          />
        )}
      />
    </Screen>
  );
}
