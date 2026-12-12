import { useRouter } from 'expo-router';
import { useCallback } from 'react';
import { FlatList, RefreshControl } from 'react-native';

import { useLive } from '@/lib/live';
import { C } from '@/lib/theme';
import type { VaultLead } from '@/lib/types';
import { useApi } from '@/lib/use-api';
import { Empty, Row, Screen, Title } from '@/ui';

export default function Leads() {
  const router = useRouter();
  const { data, refreshing, refresh, reload, error } = useApi<{ leads: VaultLead[] }>('/inside/lead-vault', { pollMs: 30_000 });
  useLive(useCallback((e) => { if (e.event === 'data') reload(); }, [reload]));
  return (
    <Screen>
      <Title sub="Leads assigned to you">Leads</Title>
      <FlatList
        data={data?.leads ?? []}
        keyExtractor={(l) => l.id}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={C.gold} />}
        ListEmptyComponent={<Empty text={error ? error.message : 'No leads assigned yet.'} />}
        renderItem={({ item }) => (
          <Row
            title={item.displayName}
            sub={`${item.vaultCode} · ${item.stage} · ${item.revealed ? item.revealedPhone : item.phoneDisplay}`}
            right={item.revealed ? 'Visible' : 'Masked'}
            onPress={() => router.push({ pathname: '/lead/[id]', params: { id: item.id } })}
          />
        )}
      />
    </Screen>
  );
}
