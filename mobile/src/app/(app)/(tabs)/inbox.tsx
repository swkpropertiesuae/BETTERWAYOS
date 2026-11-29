import { router } from 'expo-router';
import { RefreshControl, ScrollView, View } from 'react-native';

import { Avatar, Card, Divider, ErrorBanner, IconBubble, ListRow, ScreenHeader, SectionHeader, Txt } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { CHANNELS, dmChannel } from '@/lib/channels';
import { timeAgo } from '@/lib/format';
import { Brand, space, useTheme } from '@/lib/theme';
import { useApi } from '@/lib/use-api';
import type { ChannelSummary, DashboardOverview } from '@/lib/types';

export default function Inbox() {
  const t = useTheme();
  const { user } = useAuth();
  const summary = useApi<{ channels: Record<string, ChannelSummary> }>('/chat?summary=1', { pollMs: 15_000 });
  const team = useApi<DashboardOverview>('/dashboard/overview').data?.teamTaskSummary ?? [];
  const latest = summary.data?.channels ?? {};
  const owners = /shabib|warda/i;

  // People list: owners first for staff (one tap to reach the owner), most recent DMs first otherwise.
  const people = team
    .filter((m) => m.userId !== user?.id)
    .map((m) => ({ ...m, channel: user ? dmChannel(user.id, m.userId) : '', last: user ? latest[dmChannel(user.id, m.userId)] : undefined }))
    .sort((a, b) => {
      if (!user?.isOwner) {
        const d = Number(owners.test(b.name)) - Number(owners.test(a.name));
        if (d) return d;
      }
      return (b.last?.created_at ?? '').localeCompare(a.last?.created_at ?? '');
    });

  const channels = CHANNELS.filter((c) => !c.ownerOnly || user?.isOwner);

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: t.bg }}
      refreshControl={<RefreshControl refreshing={summary.refreshing} onRefresh={summary.refresh} tintColor={t.primary} />}>
      <ScreenHeader subtitle="Betterway Inside" title="Inbox" />
      <View style={{ paddingHorizontal: space.xl, paddingBottom: 120 }}>
        {summary.error ? <ErrorBanner message={summary.error.message} onRetry={summary.reload} /> : null}

        <SectionHeader title={user?.isOwner ? 'Team' : 'People'} />
        <Card padded={false}>
          {people.map((p, i) => (
            <View key={p.userId}>
              {i ? <Divider inset={68} /> : null}
              <ListRow
                left={<Avatar name={p.name} initials={p.initials} url={p.avatarUrl} size={40} online={p.checkedInToday} />}
                title={p.name}
                subtitle={p.last ? `${p.last.sender_name.split(' ')[0]}: ${p.last.body}` : p.designation}
                right={p.last ? <Txt variant="caption" tone="faint">{timeAgo(p.last.created_at)}</Txt> : null}
                onPress={() => router.push({ pathname: '/thread/[channel]', params: { channel: p.channel, title: p.name } })}
              />
            </View>
          ))}
        </Card>

        <SectionHeader title="Desks" />
        <Card padded={false}>
          {channels.map((c, i) => {
            const last = latest[c.id];
            return (
              <View key={c.id}>
                {i ? <Divider inset={64} /> : null}
                <ListRow
                  left={<IconBubble name={c.id === 'urgent-alerts' ? 'warning' : c.ownerOnly ? 'lock' : 'chat'} color={c.id === 'urgent-alerts' ? t.danger : c.ownerOnly ? Brand.gold : t.primary} />}
                  title={c.label}
                  subtitle={last ? `${last.sender_name.split(' ')[0]}: ${last.body}` : 'No messages yet'}
                  right={last ? <Txt variant="caption" tone="faint">{timeAgo(last.created_at)}</Txt> : null}
                  onPress={() => router.push({ pathname: '/thread/[channel]', params: { channel: c.id, title: c.label } })}
                />
              </View>
            );
          })}
        </Card>
      </View>
    </ScrollView>
  );
}
