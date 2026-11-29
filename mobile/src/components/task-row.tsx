import { Pressable, View } from 'react-native';

import { api } from '@/lib/api';
import { dueLabel } from '@/lib/format';
import { useTheme } from '@/lib/theme';
import type { Task, TaskStatus } from '@/lib/types';
import { Icon } from './icon';
import { Badge, priorityTone, Row, success, Txt } from './ui';

/** One-tap completable task row; optimistic, reverts on failure. */
export function TaskRow({ task, assignee, onChange }: { task: Task; assignee?: string; onChange: (next: Task) => void }) {
  const t = useTheme();
  const done = task.status === 'Done';
  const due = dueLabel(task.due_date);

  const toggle = async () => {
    const next: TaskStatus = done ? 'Todo' : 'Done';
    if (next === 'Done') success();
    onChange({ ...task, status: next });
    try {
      await api(`/tasks/${task.id}`, { method: 'PATCH', body: { status: next } });
    } catch {
      onChange(task);
    }
  };

  return (
    <Row style={{ paddingVertical: 12, paddingHorizontal: 16, alignItems: 'flex-start' }}>
      <Pressable
        onPress={toggle}
        hitSlop={12}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: done }}
        accessibilityLabel={`Mark ${task.title} ${done ? 'not done' : 'done'}`}
        style={{ paddingTop: 1 }}>
        <Icon name={done ? 'checkCircle' : 'circle'} size={24} color={done ? t.success : t.textFaint} />
      </Pressable>
      <View style={{ flex: 1, gap: 4 }}>
        <Txt variant="bodyStrong" style={done && { textDecorationLine: 'line-through', color: t.textFaint }} numberOfLines={2}>
          {task.title}
        </Txt>
        <Row style={{ gap: 6, flexWrap: 'wrap' }}>
          {task.priority !== 'Normal' ? <Badge label={task.priority} tone={priorityTone(task.priority)} /> : null}
          <Txt variant="caption" tone={due.overdue && !done ? 'danger' : 'muted'}>
            {due.text}
          </Txt>
          {assignee ? (
            <Txt variant="caption" tone="faint">
              · {assignee}
            </Txt>
          ) : null}
          {task.contactName ? (
            <Txt variant="caption" tone="faint" numberOfLines={1}>
              · {task.contactName}
            </Txt>
          ) : null}
        </Row>
      </View>
    </Row>
  );
}
