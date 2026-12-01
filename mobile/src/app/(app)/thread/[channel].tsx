import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { FlatList, KeyboardAvoidingView, Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useHeaderHeight } from 'expo-router/react-navigation';

import { Icon } from '@/components/icon';
import { EmptyState, ErrorBanner, tap, Txt } from '@/components/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { fontFor, radius, space, useTheme } from '@/lib/theme';
import { useApi } from '@/lib/use-api';
import type { ChatMessage } from '@/lib/types';

export default function Thread() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const headerHeight = useHeaderHeight();
  const { channel, title } = useLocalSearchParams<{ channel: string; title?: string }>();
  const { user } = useAuth();
  const path = `/chat?channel=${encodeURIComponent(channel)}`;
  const { data, error, reload, mutate } = useApi<{ messages: ChatMessage[] }>(path, { pollMs: 4_000 });
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const messages = [...(data?.messages ?? [])].reverse();

  const send = async () => {
    const body = text.trim();
    if (!body || !user) return;
    tap();
    setSending(true);
    const optimistic: ChatMessage = {
      id: `local-${Date.now()}`,
      channel,
      sender_id: user.id,
      sender_name: user.name,
      sender_role: user.role,
      message_kind: 'TEXT',
      body,
      created_at: new Date().toISOString(),
    };
    mutate((prev) => ({ messages: [...(prev?.messages ?? []), optimistic] }));
    setText('');
    try {
      await api('/chat', { body: { channel, body } });
      reload();
    } catch {
      mutate((prev) => prev && { messages: prev.messages.filter((m) => m.id !== optimistic.id) });
      setText(body);
    } finally {
      setSending(false);
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: t.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={headerHeight}>
      <Stack.Screen options={{ title: title ?? 'Chat' }} />
      {error ? (
        <View style={{ padding: space.lg }}>
          <ErrorBanner message={error.message} onRetry={reload} />
        </View>
      ) : null}
      <FlatList
        inverted
        data={messages}
        keyExtractor={(m) => m.id}
        contentContainerStyle={{ padding: space.lg, gap: space.sm }}
        ListEmptyComponent={data ? <View style={{ transform: [{ scaleY: -1 }] }}><EmptyState icon="chat" title="Start the conversation" /></View> : undefined}
        renderItem={({ item: m, index }) => {
          const mine = m.sender_id === user?.id;
          const prev = messages[index + 1];
          const showName = !mine && prev?.sender_id !== m.sender_id;
          const alert = m.message_kind === 'SOS' || m.message_kind === 'ALERT';
          return (
            <View style={{ alignItems: mine ? 'flex-end' : 'flex-start' }}>
              {showName ? (
                <Txt variant="caption" tone="faint" style={{ marginLeft: 6, marginBottom: 2 }}>
                  {m.sender_name}
                </Txt>
              ) : null}
              <View
                style={[
                  styles.bubble,
                  mine ? { backgroundColor: t.primary, borderBottomRightRadius: 6 } : { backgroundColor: t.surface, borderColor: t.border, borderWidth: StyleSheet.hairlineWidth, borderBottomLeftRadius: 6 },
                  alert && { backgroundColor: `${t.danger}22`, borderColor: t.danger },
                ]}>
                <Txt style={{ color: mine && !alert ? t.primaryText : t.text }}>{m.body}</Txt>
                <Txt variant="caption" style={{ fontSize: 11, marginTop: 2, alignSelf: 'flex-end', color: mine && !alert ? `${t.primaryText}aa` : t.textFaint }}>
                  {new Date(m.created_at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}
                </Txt>
              </View>
            </View>
          );
        }}
      />
      <View style={[styles.composer, { borderTopColor: t.border, backgroundColor: t.surface, paddingBottom: Math.max(insets.bottom, space.sm) }]}>
        <TextInput
          value={text}
          onChangeText={setText}
          placeholder="Message"
          placeholderTextColor={t.textFaint}
          multiline
          maxLength={4000}
          style={[styles.input, { backgroundColor: t.surfaceAlt, color: t.text, fontFamily: fontFor(400) }]}
        />
        <Pressable onPress={send} disabled={!text.trim() || sending} accessibilityLabel="Send message" hitSlop={8}>
          <Icon name="send" size={32} color={text.trim() ? t.primary : t.textFaint} />
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  bubble: { maxWidth: '82%', paddingHorizontal: 14, paddingVertical: 9, borderRadius: 18 },
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: space.sm, paddingHorizontal: space.md, paddingTop: space.sm, borderTopWidth: StyleSheet.hairlineWidth },
  input: { flex: 1, minHeight: 40, maxHeight: 120, borderRadius: radius.lg, paddingHorizontal: 14, paddingTop: 10, paddingBottom: 10, fontSize: 16 },
});
