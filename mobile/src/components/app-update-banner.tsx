import { useEffect } from 'react';
import { Alert, Linking, Pressable, StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Txt } from '@/components/ui';
import { Brand, radius, space } from '@/lib/theme';
import { useApi } from '@/lib/use-api';

interface UpdateStatus {
  latestBuild: number | null;
  myBuild: number | null;
  needsUpdate: boolean;
  downloadUrl: string | null;
  releasePageUrl: string;
}

/** Ask again at most once an hour while the app stays open; the banner stays until the new build is installed. */
const ALERT_EVERY_MS = 60 * 60 * 1000;
let lastAlertAt = 0;

/**
 * Home-screen update notice: when a newer build of the app is published, pop an alert (hourly while it is still
 * out of date) and keep a high-contrast banner on the home screen until this phone runs it.
 */
export function AppUpdateBanner() {
  const { data } = useApi<UpdateStatus>('/mobile/update-status', { pollMs: 10 * 60_000 });
  const rawUrl = data?.downloadUrl || data?.releasePageUrl || null;
  const url = rawUrl && /^https:\/\//i.test(rawUrl.trim()) ? rawUrl.trim() : null;

  useEffect(() => {
    if (!data?.needsUpdate || !data.latestBuild || !url) return;
    if (Date.now() - lastAlertAt < ALERT_EVERY_MS) return;
    lastAlertAt = Date.now();
    Alert.alert(
      'App update available',
      `Build ${data.latestBuild} of the Betterway app is out${data.myBuild ? ` (you have build ${data.myBuild})` : ''}. Install it to stay in sync with the office.`,
      [
        { text: 'Later', style: 'cancel' },
        { text: 'Update now', onPress: () => void Linking.openURL(url) },
      ],
    );
  }, [data, url]);

  if (!data?.needsUpdate || !url) return null;
  return (
    <Pressable
      onPress={() => void Linking.openURL(url)}
      accessibilityRole="button"
      accessibilityLabel={`Update Betterway app to build ${data.latestBuild}`}
      style={({ pressed }) => [styles.banner, pressed && { opacity: 0.9 }]}>
      <View style={styles.iconWrap}>
        <Icon name="warning" size={18} color="#070e1a" />
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Txt variant="label" style={{ color: Brand.gold, letterSpacing: 1 }}>
          UPDATE AVAILABLE · BUILD {data.latestBuild}
        </Txt>
        <Txt variant="bodyStrong" style={{ color: '#ffffff' }} numberOfLines={2}>
          Install Betterway OS build {data.latestBuild}
        </Txt>
        <Txt variant="caption" style={{ color: '#d7ece5' }} numberOfLines={2}>
          {data.myBuild ? `Running build ${data.myBuild}. Tap to download the latest release.` : 'Tap to download the latest version.'}
        </Txt>
      </View>
      <View style={styles.ctaPill}>
        <Txt variant="caption" style={{ color: '#070e1a', fontWeight: '800' }}>
          Update
        </Txt>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    backgroundColor: '#074637',
    borderColor: Brand.gold,
    borderWidth: 1.5,
    borderRadius: radius.lg,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    marginBottom: space.lg,
  },
  iconWrap: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: Brand.gold,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ctaPill: {
    backgroundColor: Brand.gold,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radius.pill,
  },
});
