import { useEffect } from 'react';
import { Alert, Linking } from 'react-native';

import { Card, IconBubble, ListRow } from '@/components/ui';
import { Brand } from '@/lib/theme';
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
 * out of date) and keep a banner on the home screen until this phone runs it.
 */
export function AppUpdateBanner() {
  const { data } = useApi<UpdateStatus>('/mobile/update-status', { pollMs: 10 * 60_000 });
  const url = data?.downloadUrl || data?.releasePageUrl || null;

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
    <Card padded={false} style={{ marginBottom: 16 }}>
      <ListRow
        left={<IconBubble name="warning" color={Brand.gold} />}
        title={`Update the app to build ${data.latestBuild}`}
        subtitle={data.myBuild ? `This phone runs build ${data.myBuild}. Tap to download.` : 'Tap to download the latest version.'}
        onPress={() => void Linking.openURL(url)}
      />
    </Card>
  );
}
