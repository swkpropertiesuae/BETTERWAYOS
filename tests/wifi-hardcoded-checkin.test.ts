import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { isOfficeWifiLanIp, OFFICIAL_OFFICE_WIFI } from '@/lib/attendance/office-network';
import { verifyOfficeWifiConnection } from '@/lib/attendance/hikvision';

const root = process.cwd();
const read = (rel: string) => fs.readFileSync(path.join(root, rel), 'utf8');

describe('Hardcoded Betterway_Mortgage Office Wi-Fi Check-In & Indoor GPS Drift Bypass', () => {
  it('1. Strictly matches hardcoded Betterway_Mortgage router LAN subnet 10.255.254.0/24', () => {
    expect(OFFICIAL_OFFICE_WIFI.ssid).toBe('Betterway_Mortgage');
    expect(OFFICIAL_OFFICE_WIFI.lanCidr).toBe('10.255.254.0/24');

    expect(isOfficeWifiLanIp('10.255.254.1')).toBe(true);
    expect(isOfficeWifiLanIp('10.255.254.31')).toBe(true);
    expect(isOfficeWifiLanIp('10.255.254.254')).toBe(true);
    expect(isOfficeWifiLanIp('::ffff:10.255.254.45')).toBe(true);

    expect(isOfficeWifiLanIp('10.255.254.0')).toBe(false);
    expect(isOfficeWifiLanIp('10.255.254.255')).toBe(false);
    expect(isOfficeWifiLanIp('192.168.1.31')).toBe(false);
    expect(isOfficeWifiLanIp('10.255.253.31')).toBe(false);
    expect(isOfficeWifiLanIp('')).toBe(false);
  });

  it('2. Verifies Betterway_Mortgage office Wi-Fi via LAN IP or pinned Public Office IP and rejects foreign networks', () => {
    // Phone on Betterway_Mortgage Wi-Fi (LAN 10.255.254.31) behind unpinned Etisalat public IP
    const lanRes = verifyOfficeWifiConnection({
      clientIp: '86.99.44.12',
      localIp: '10.255.254.31',
      wifiSsid: 'Betterway_Mortgage',
      configuredSsid: 'Betterway_Mortgage',
      configuredCidr: '10.255.254.0/24,127.0.0.1/32',
    });
    expect(lanRes.verified).toBe(true);
    expect(lanRes.method).toBe('office_wifi_lan');

    // Web browser on pinned office Etisalat public IP
    const pubRes = verifyOfficeWifiConnection({
      clientIp: '86.99.44.12',
      configuredSsid: 'Betterway_Mortgage',
      configuredCidr: '10.255.254.0/24,86.99.44.12/32',
    });
    expect(pubRes.verified).toBe(true);
    expect(pubRes.method).toBe('office_public_ip');

    // Remote home Wi-Fi or cellular rejected
    const remoteRes = verifyOfficeWifiConnection({
      clientIp: '5.107.22.10',
      localIp: '192.168.1.42',
      wifiSsid: 'Betterway_Mortgage',
      configuredSsid: 'Betterway_Mortgage',
      configuredCidr: '10.255.254.0/24,127.0.0.1/32',
    });
    expect(remoteRes.verified).toBe(false);

    // Wrong SSID rejected even if local IP matched
    const wrongSsid = verifyOfficeWifiConnection({
      clientIp: '86.99.44.12',
      localIp: '10.255.254.31',
      wifiSsid: 'Starbucks_Guest',
      configuredSsid: 'Betterway_Mortgage',
      configuredCidr: '10.255.254.0/24,86.99.44.12/32',
    });
    expect(wrongSsid.verified).toBe(false);
  });

  it('3. Wires direct wifi_checkin action on backend, Web QR scanner, and Mobile Check-In screen without indoor GPS blocking', () => {
    const hikvision = read('src/lib/attendance/hikvision.ts');
    expect(hikvision).toContain('export async function processOfficeWifiCheckIn');
    expect(hikvision).toContain('if (requireGeofence && !wifiCheck.verified)');

    const route = read('src/app/api/v1/attendance/checkin/route.ts');
    expect(route).toContain("body.action === 'wifi_checkin'");
    expect(route).toContain('processOfficeWifiCheckIn');
    expect(route).toContain('onOfficeWifiIp');

    const qrPage = read('src/app/os/qr-scanner/page.tsx');
    expect(qrPage).toContain('handleWifiCheckIn');
    expect(qrPage).toContain("action: 'wifi_checkin'");

    const mobileGeofence = read('mobile/src/lib/geofence.ts');
    expect(mobileGeofence).toContain("from 'expo-network'");
    expect(mobileGeofence).toContain('isOfficeWifiLanIp');
    expect(mobileGeofence).toContain('wifiVerified');

    const mobileCheckIn = read('mobile/src/app/(app)/check-in.tsx');
    expect(mobileCheckIn).toContain("action: 'wifi_checkin'");
    expect(mobileCheckIn).toContain('office.wifiVerified');
    expect(mobileCheckIn).toContain('GPS meter drift bypassed');
  });
});
