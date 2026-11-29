import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { RefreshControl, SectionList, View } from 'react-native';

import { useAuth, isSupervisor } from '@/lib/auth';
import { useTheme, space } from '@/lib/theme';
import { useApi } from '@/lib/use-api';
import type { DashboardOverview, Task } from '@/lib/types';
import { todayDubai } from '@/lib/format';
import { TaskRow } from './task-row';
import { Button, Card, Divider, EmptyState, ErrorBanner, ScreenHeader, Segmented, Skeleton, Txt } from './ui';

type Scope = 'mine' | 'team';

/** Shared by the Tasks tab (advisors) and the All tasks screen (owners). */
export function TasksView({ initialScope = 'mine', showHeader = true }: { initialScope?: Scope; showHeader?: boolean }) {
  const t = useTheme();
  const { user } = useAuth();
  const supervisor = isSupervisor(user);
  const [scope, setScope] = useState<Scope>(supervisor ? initialScope : 'mine');
  const [showDone, setShowDone] = useState(false);
  const { data, error, loading, refreshing, refresh, reload, mutate } = useApi<{ tasks: Task[] }>(`/tasks?scope=${scope === 'team' ? 'all' : 'mine'}`);
  const people = useApi<DashboardOverview>('/dashboard/overview').data?.teamTaskSummary ?? [];
  const nameOf = (id: string) => people.find((p) => p.userId === id)?.name.split(' ')[0];

  const sections = useMemo(() => {
    const today = todayDubai();
    const tasks = data?.tasks ?? [];
    const open = tasks.filter((x) => x.status !== 'Done');
    const groups = [
      { title: 'Overdue', data: open.filter((x) => x.due_date < today) },
      { title: 'Today', data: open.filter((x) => x.due_date === today) },
      { title: 'Upcoming', data: open.filter((x) => x.due_date > today) },
    ];
    if (showDone) groups.push({ title: 'Done', data: tasks.filter((x) => x.status === 'Done').slice(0, 30) });
    return groups.filter((g) => g.data.length);
  }, [data, showDone]);

  const onChange = (next: Task) => mutate((prev) => prev && { tasks: prev.tasks.map((x) => (x.id === next.id ? next : x)) });

  return (
    <SectionList
      style={{ flex: 1, backgroundColor: t.bg }}
      sections={sections}
      keyExtractor={(x) => x.id}
      stickySectionHeadersEnabled={false}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={t.primary} />}
      contentContainerStyle={{ paddingBottom: 120 }}
      ListHeaderComponent={
        <View>
          {showHeader ? <ScreenHeader subtitle="Follow-ups & to-dos" title="Tasks" right={<Button small icon="plus" title="Task" onPress={() => router.push('/new-task')} />} /> : <View style={{ height: space.lg }} />}
          <View style={{ paddingHorizontal: space.xl, gap: space.md }}>
            {supervisor ? (
              <Segmented<Scope>
                value={scope}
                onChange={setScope}
                options={[
                  { value: 'mine', label: 'Mine' },
                  { value: 'team', label: 'Whole team' },
                ]}
              />
            ) : null}
            {error ? <ErrorBanner message={error.message} onRetry={reload} /> : null}
            {loading && !data ? [0, 1, 2].map((i) => <Skeleton key={i} height={64} />) : null}
          </View>
        </View>
      }
      renderSectionHeader={({ section }) => (
        <Txt variant="label" tone={section.title === 'Overdue' ? 'danger' : 'faint'} style={{ paddingHorizontal: space.xl, marginTop: space.xl, marginBottom: space.sm }}>
          {section.title} · {section.data.length}
        </Txt>
      )}
      renderItem={({ item, index, section }) => (
        <View style={{ marginHorizontal: space.xl }}>
          <Card
            padded={false}
            style={{
              borderTopLeftRadius: index === 0 ? 16 : 0,
              borderTopRightRadius: index === 0 ? 16 : 0,
              borderBottomLeftRadius: index === section.data.length - 1 ? 16 : 0,
              borderBottomRightRadius: index === section.data.length - 1 ? 16 : 0,
              borderTopWidth: index === 0 ? undefined : 0,
            }}>
            {index ? <Divider inset={52} /> : null}
            <TaskRow task={item} onChange={onChange} assignee={scope === 'team' && item.assigned_to !== user?.id ? nameOf(item.assigned_to) : undefined} />
          </Card>
        </View>
      )}
      ListEmptyComponent={loading ? undefined : <EmptyState icon="checkCircle" title="Nothing open" body="Add a task or follow-up to keep cases moving." />}
      ListFooterComponent={
        data?.tasks.some((x) => x.status === 'Done') ? (
          <Button kind="ghost" title={showDone ? 'Hide completed' : 'Show completed'} onPress={() => setShowDone((v) => !v)} style={{ marginTop: space.lg }} />
        ) : undefined
      }
    />
  );
}
