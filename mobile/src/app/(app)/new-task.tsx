import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, ScrollView, View } from 'react-native';

import { Avatar, Button, Chip, Field, Row, success, Txt, warn } from '@/components/ui';
import { api } from '@/lib/api';
import { isSupervisor, useAuth } from '@/lib/auth';
import { todayDubai } from '@/lib/format';
import { space, useTheme } from '@/lib/theme';
import { useApi } from '@/lib/use-api';
import type { DashboardOverview, TaskPriority } from '@/lib/types';

const PRIORITIES: TaskPriority[] = ['Critical', 'High', 'Normal', 'Low'];

function addDays(n: number) {
  const d = new Date(`${todayDubai()}T12:00:00`);
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
}

export default function NewTask() {
  const t = useTheme();
  const { assignee, caseId, caseLabel } = useLocalSearchParams<{ assignee?: string; caseId?: string; caseLabel?: string }>();
  const { user } = useAuth();
  const canAssign = isSupervisor(user);
  const team = useApi<DashboardOverview>('/dashboard/overview').data?.teamTaskSummary ?? [];
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<TaskPriority>('Normal');
  const [due, setDue] = useState(todayDubai());
  const [to, setTo] = useState(assignee ?? user?.id ?? '');
  const [busy, setBusy] = useState(false);

  const dueOptions: [string, string][] = [
    ['Today', todayDubai()],
    ['Tomorrow', addDays(1)],
    ['In 3 days', addDays(3)],
    ['Next week', addDays(7)],
  ];

  const save = async () => {
    if (!title.trim()) {
      warn();
      return;
    }
    setBusy(true);
    try {
      await api('/tasks', { body: { title: title.trim(), description: description.trim(), priority, dueDate: due, assignedTo: canAssign ? to : undefined, caseId } });
      success();
      router.back();
    } catch (err) {
      warn();
      Alert.alert('Could not create task', (err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ padding: space.xl, paddingTop: space.xxl, gap: space.lg }} keyboardShouldPersistTaps="handled">
      <View>
        <Txt variant="title">New task</Txt>
        {caseLabel ? <Txt tone="muted">For {caseLabel}</Txt> : null}
      </View>
      <Field label="What needs doing" value={title} onChangeText={setTitle} placeholder="e.g. Chase salary certificate from client" autoFocus maxLength={200} />
      <View style={{ gap: space.sm }}>
        <Txt variant="label" tone="muted">
          Priority
        </Txt>
        <Row style={{ gap: space.sm, flexWrap: 'wrap' }}>
          {PRIORITIES.map((p) => (
            <Chip key={p} label={p} selected={priority === p} color={p === 'Critical' ? t.danger : p === 'High' ? t.warning : undefined} onPress={() => setPriority(p)} />
          ))}
        </Row>
      </View>
      <View style={{ gap: space.sm }}>
        <Txt variant="label" tone="muted">
          Due
        </Txt>
        <Row style={{ gap: space.sm, flexWrap: 'wrap' }}>
          {dueOptions.map(([label, value]) => (
            <Chip key={label} label={label} selected={due === value} onPress={() => setDue(value)} />
          ))}
        </Row>
      </View>
      {canAssign && team.length ? (
        <View style={{ gap: space.sm }}>
          <Txt variant="label" tone="muted">
            Assign to
          </Txt>
          <Row style={{ gap: space.sm, flexWrap: 'wrap' }}>
            {team.map((m) => (
              <Chip key={m.userId} label={m.userId === user?.id ? 'Me' : m.name.split(' ')[0]} selected={to === m.userId} onPress={() => setTo(m.userId)} />
            ))}
          </Row>
          {to && to !== user?.id ? (
            <Row>
              <Avatar size={24} name={team.find((m) => m.userId === to)?.name} url={team.find((m) => m.userId === to)?.avatarUrl} />
              <Txt variant="caption" tone="muted">
                They will see it in their Tasks tab.
              </Txt>
            </Row>
          ) : null}
        </View>
      ) : null}
      <Field label="Notes (optional)" value={description} onChangeText={setDescription} multiline maxLength={2000} />
      <Button title="Create task" loading={busy} disabled={!title.trim()} onPress={save} />
    </ScrollView>
  );
}
