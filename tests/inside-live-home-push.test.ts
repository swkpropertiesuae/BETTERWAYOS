import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const root = process.cwd();
const read = (rel: string) => fs.readFileSync(path.join(root, rel), 'utf8');

describe('Betterway Inside live updates, instant push notifications, and Home quick-chat prominence', () => {
  it('1. Backend chat and notifications routes disable caching and await live delivery synchronously', () => {
    const chatRoute = read('src/app/api/v1/chat/route.ts');
    expect(chatRoute).toContain("'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0'");
    expect(chatRoute).toContain('await notifyNewChatMessage(data)');
    expect(chatRoute).not.toContain('after(() => notifyNewChatMessage(data))');

    const chatStateRoute = read('src/app/api/v1/chat/state/route.ts');
    expect(chatStateRoute).not.toContain('after(');
    expect(chatStateRoute).toContain('await broadcastLive(');

    const notifRoute = read('src/app/api/v1/notifications/route.ts');
    expect(notifRoute).toContain("'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0'");

    const notify = read('src/lib/chat/notify.ts');
    expect(notify).toContain("from('notifications').insert(notifRows)");
    expect(notify).toContain('dispatchExpoPushToUsers');
    expect(notify).toContain('broadcastLive(');
    expect(notify).toContain('withSoftTimeout');
  });

  it('2. Web OS mounts global InsideLiveNotifier with Browser Push, chime, and inline Quick Reply', () => {
    const provider = read('src/components/os/OsProvider.tsx');
    expect(provider).toContain('InsideLiveNotifier');
    expect(provider).toContain('<InsideLiveNotifier user={user} onToast={toast} />');

    const notifier = read('src/components/os/InsideLiveNotifier.tsx');
    expect(notifier).toContain('INSIDE_UNREAD_EVENT');
    expect(notifier).toContain('new window.Notification(');
    expect(notifier).toContain('playInsideNotificationChime');
    expect(notifier).toContain('Quick reply to');
    expect(notifier).toContain('BrowserPushToggleButton');
  });

  it('3. Web OS Home highlights QuickInsideHomeWidget right below Welcome Banner and OsShell highlights live Inside unread badge', () => {
    const home = read('src/app/os/page.tsx');
    expect(home).toContain("import { QuickInsideHomeWidget } from '@/components/os/QuickInsideHomeWidget'");
    expect(home).toContain('<QuickInsideHomeWidget />');

    const quickWidget = read('src/components/os/QuickInsideHomeWidget.tsx');
    expect(quickWidget).toContain('Betterway Inside · Quick Live');
    expect(quickWidget).toContain('BrowserPushToggleButton');
    expect(quickWidget).toContain('startLiveKitCall');
    expect(quickWidget).toContain('/api/v1/chat');

    const shell = read('src/components/os/OsShell.tsx');
    expect(shell).toContain('function InsideTopButton');
    expect(shell).toContain('<InsideTopButton enabled={!!user} />');
    expect(shell).toContain('INSIDE_UNREAD_EVENT');
    expect(shell).toContain("p.event === 'chat' || p.event === 'data'");

    expect(read('src/components/inside/InsideIntegrationsPanel.tsx')).toContain('BrowserPushToggleButton');
    const insidePage = read('src/components/inside/InternalWhatsAppPane.tsx');
    expect(insidePage).toContain("fetch('/api/v1/chat/state'");
  });

  it('4. Mobile app fires instant local heads-up chat push banners and highlights QuickInsideHome on Home', () => {
    const engine = read('mobile/src/lib/notifications-engine.ts');
    expect(engine).toContain('seenChatMessageByChannel');
    expect(engine).toContain('categoryIdentifier: CHAT_CATEGORY');
    expect(engine).toContain("channelId: NativeChannelId = urgent ? 'urgent-alerts' : 'chat'");
    expect(engine).toContain("params.get('tab')");
    expect(engine).toContain("params.get('dm')");

    const layout = read('mobile/src/app/_layout.tsx');
    expect(layout).toContain('useLive((e)');
    expect(layout).toContain('syncLiveNotificationsAndBadge(user?.id)');
    expect(layout).toContain('5_000');

    const mobileHome = read('mobile/src/app/(app)/(tabs)/index.tsx');
    expect(mobileHome).toContain("import { QuickInsideHome } from '@/components/quick-inside-home'");
    expect(mobileHome).toContain('<QuickInsideHome team={data.teamTaskSummary} />');

    const mobileQuick = read('mobile/src/components/quick-inside-home.tsx');
    expect(mobileQuick).toContain('Betterway Inside');
    expect(mobileQuick).toContain("api<{ message?: ChatMessage }>('/chat'");
    expect(mobileQuick).toContain('useLive((e)');
  });
});
