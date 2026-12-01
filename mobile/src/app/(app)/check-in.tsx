import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Location from 'expo-location';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/icon';
import { Button, success, Txt, warn } from '@/components/ui';
import { api } from '@/lib/api';
import { useOfficeDistance } from '@/lib/geofence';
import { Brand, radius, space } from '@/lib/theme';

type State = { kind: 'scan' } | { kind: 'busy' } | { kind: 'done'; time: string; late: number } | { kind: 'error'; message: string };

export default function CheckIn() {
  const insets = useSafeAreaInsets();
  const [permission, requestPermission] = useCameraPermissions();
  const [state, setState] = useState<State>({ kind: 'scan' });
  const handled = useRef(false);
  const office = useOfficeDistance();

  const onScan = async (qrToken: string) => {
    if (handled.current) return;
    handled.current = true;
    setState({ kind: 'busy' });
    let coords: { latitude?: number; longitude?: number } = {};
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (perm.granted) {
        const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
        coords = { latitude: pos.coords.latitude, longitude: pos.coords.longitude };
      }
    } catch {
      /* server decides whether GPS is mandatory (geofence lock) */
    }
    try {
      const res = await api<{ dubaiTimeStr?: string; lateMinutes?: number }>('/attendance/checkin', { body: { qrToken, ...coords } });
      success();
      setState({ kind: 'done', time: res.dubaiTimeStr ?? '', late: res.lateMinutes ?? 0 });
    } catch (err) {
      warn();
      setState({ kind: 'error', message: (err as Error).message });
    }
  };

  const retry = () => {
    handled.current = false;
    setState({ kind: 'scan' });
  };

  return (
    <View style={{ flex: 1, backgroundColor: Brand.navy }}>
      {permission?.granted && state.kind === 'scan' && !(office.branch?.geofence_lock_enabled && office.inside === false) ? (
        <CameraView style={StyleSheet.absoluteFill} facing="back" barcodeScannerSettings={{ barcodeTypes: ['qr'] }} onBarcodeScanned={({ data }) => void onScan(data)} />
      ) : null}

      <View style={[styles.top, { paddingTop: insets.top + space.md }]}>
        <Txt variant="h2" tone="heroText">
          Office check-in
        </Txt>
        <Button small kind="secondary" title="Close" color="#fff" style={styles.glass} onPress={() => router.back()} />
      </View>

      <View style={[styles.fence, { borderColor: office.inside ? Brand.mint : office.inside === false ? '#ff8a80' : 'rgba(255,255,255,0.2)' }]}>
        <Icon name="pin" size={16} color={office.inside ? Brand.mint : office.inside === false ? '#ff8a80' : '#b9e6cb'} />
        <Txt variant="caption" tone="heroText" style={{ flex: 1 }}>
          {office.denied
            ? 'Location is off. Turn it on so the office geofence can confirm you.'
            : office.distance === null
              ? 'Locating you…'
              : office.inside
                ? `Inside the office geofence · ${office.distance} m from ${office.branch?.name ?? 'office'}`
                : `${office.distance >= 1000 ? `${(office.distance / 1000).toFixed(1)} km` : `${office.distance} m`} from the office · check-in opens within ${office.branch?.geofence_radius_m ?? 150} m`}
        </Txt>
      </View>

      <View style={styles.center}>
        {!permission ? null : !permission.granted ? (
          <View style={styles.panel}>
            <Icon name="qr" size={40} color={Brand.gold} />
            <Txt variant="h2" tone="heroText" style={{ textAlign: 'center' }}>
              Camera access needed
            </Txt>
            <Txt tone="heroMuted" style={{ textAlign: 'center' }}>
              Scan the live QR on the reception screen to check in.
            </Txt>
            <Button title="Allow camera" kind="gold" onPress={requestPermission} style={{ alignSelf: 'stretch' }} />
          </View>
        ) : state.kind === 'scan' ? (
          <>
            <View style={styles.frame} />
            <Txt tone="heroText" style={styles.hint}>
              Point at the reception QR. It refreshes every 20 seconds.
            </Txt>
          </>
        ) : state.kind === 'busy' ? (
          <View style={styles.panel}>
            <ActivityIndicator color={Brand.gold} size="large" />
            <Txt tone="heroText">Checking you in…</Txt>
          </View>
        ) : state.kind === 'done' ? (
          <View style={styles.panel}>
            <Icon name="checkCircle" size={56} color={Brand.mint} />
            <Txt variant="title" tone="heroText">
              Checked in {state.time}
            </Txt>
            <Txt tone="heroMuted">{state.late > 0 ? `${state.late} min after shift start.` : 'On time. Have a great day.'}</Txt>
            <Button title="Done" kind="gold" onPress={() => router.back()} style={{ alignSelf: 'stretch' }} />
          </View>
        ) : (
          <View style={styles.panel}>
            <Icon name="warning" size={44} color="#ff8a80" />
            <Txt tone="heroText" style={{ textAlign: 'center' }}>
              {state.message}
            </Txt>
            <Button title="Scan again" kind="gold" onPress={retry} style={{ alignSelf: 'stretch' }} />
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.xl },
  fence: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginHorizontal: space.xl, marginTop: space.md, padding: space.md, borderRadius: radius.md, borderWidth: 1, backgroundColor: 'rgba(7,29,18,0.7)' },
  glass: { backgroundColor: 'rgba(255,255,255,0.14)', borderColor: 'transparent' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl },
  frame: { width: 250, height: 250, borderRadius: radius.xl, borderWidth: 3, borderColor: Brand.gold },
  hint: { marginTop: space.xl, textAlign: 'center', backgroundColor: 'rgba(7,29,18,0.6)', paddingHorizontal: space.lg, paddingVertical: space.sm, borderRadius: radius.md, overflow: 'hidden' },
  panel: { alignSelf: 'stretch', alignItems: 'center', gap: space.md, padding: space.xxl, borderRadius: radius.xl, backgroundColor: 'rgba(255,255,255,0.06)' },
});
