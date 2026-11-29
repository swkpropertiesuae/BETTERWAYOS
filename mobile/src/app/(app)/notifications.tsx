import { useEffect } from 'react';
import { FlatList, RefreshControl, View } from 'react-native';

import { Card, EmptyState, ErrorBanner, IconBubble, Row, Txt } from '@/components/ui';
import { api } from '@/lib/api';
import { timeAgo } from '@/lib/format';
import { space, useTheme } from '@/lib/theme';
import { useApi } from '@/lib/use-api';
import type { NotificationItem } from '@/lib/types';

export default function Notifications() {
  const t = useTheme();
  const { data, error, refreshing, refresh, reload } = useApi<{ notifications: NotificationItem[] }>('/notifications');

  // Opening the list marks everything read on the server (same as the web bell).
  useEffect(() => {
    const t = setTimeout(() => void api('/notifications', { body: {} }).catch(() => {}), 1500);
    return () => clearTimeout(t);
  }, []);

  return (
    <FlatList
      style={{ flex: 1, backgroundColor: t.bg }}
      data={data?.notifications ?? []}
      keyExtractor={(n) => n.id}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={t.primary} />}
      contentContainerStyle={{ padding: space.xl, gap: space.sm }}
      ListHeaderComponent={error ? <ErrorBanner message={error.message} onRetry={reload} /> : undefined}
      ListEmptyComponent={data ? <EmptyState icon="bell" title="You're all caught up" /> : undefined}
      renderItem={({ item: n }) => {
        const c = n.severity === 'critical' ? t.danger : n.severity === 'warning' ? t.warning : t.info;
        return (
          <Card style={!n.is_read && { borderColor: c }}>
            <Row style={{ alignItems: 'flex-start' }}>
              <IconBubble name={n.severity === 'info' ? 'bell' : 'warning'} color={c} />
              <View style={{ flex: 1, gap: 2 }}>
                <Txt variant="bodyStrong">{n.title}</Txt>
                <Txt variant="caption" tone="muted">
                  {n.body}
                </Txt>
                <Txt variant="caption" tone="faint">
                  {timeAgo(n.created_at)}
                </Txt>
              </View>
            </Row>
          </Card>
        );
      }}
    />
  );
}
