/**
 * Official Betterway Mortgages LLC Dubai Office Wi-Fi & Network Specification.
 * Locked directly to the verified Oud Metha / Umm Hurair 2 office router configuration:
 * - SSID: Betterway_Mortgage (Wi-Fi 5 · 802.11ac · WPA2-Personal · 5 GHz Ch 44)
 * - Local Gateway: 10.255.254.1 (LAN Subnet 10.255.254.0/24, station 10.255.254.31)
 * - ISP DNS: 213.42.20.20, 195.229.241.222 (Etisalat by e& UAE)
 */
export const OFFICIAL_OFFICE_WIFI = {
  branchId: 'BR-OUDMETHA',
  branchName: 'Betterway Mortgages HQ — Oud Metha / Umm Hurair 2',
  address: 'Office 603, B1, Abdulla Ali Hamad Saeed Bu Haleeba Building, Umm Hurair 2, Dubai, UAE',
  ssid: 'Betterway_Mortgage',
  protocol: 'Wi-Fi 5 (802.11ac)',
  security: 'WPA2-Personal',
  bandChannel: '5 GHz (Channel 44)',
  gatewayIp: '10.255.254.1',
  lanCidr: '10.255.254.0/24',
  defaultAllowedCidr: '10.255.254.0/24,127.0.0.1/32',
  dnsServers: ['213.42.20.20', '195.229.241.222'] as readonly string[],
  ispProvider: 'Etisalat by e& UAE',
  referenceStationMac: '9C:C7:D3:B8:75:FC',
  latitude: 25.2397,
  longitude: 55.3119,
  geofenceRadiusM: 150,
} as const;

export const LEGACY_PLACEHOLDER_SSIDS = new Set([
  'betterway-oudmetha-5g',
  'betterway-office-wifi',
]);

export function isLegacyPlaceholderSsid(ssid: string | null | undefined): boolean {
  const clean = String(ssid || '').trim().toLowerCase();
  return !clean || LEGACY_PLACEHOLDER_SSIDS.has(clean);
}

/** Upgrades any pre-production legacy SSID placeholder to the verified Betterway_Mortgage router config. */
export function normalizeOfficeBranchWifi<T extends Record<string, unknown>>(branch: T): {
  normalized: T;
  upgraded: boolean;
} {
  const currentSsid = typeof branch.wifi_ssid === 'string' ? branch.wifi_ssid : '';
  const currentCidr = typeof branch.office_ip_cidr === 'string' ? branch.office_ip_cidr : '';
  const needsSsidUpgrade = isLegacyPlaceholderSsid(currentSsid);
  const needsCidrUpgrade = !currentCidr.trim() || currentCidr.includes('192.168.');
  if (!needsSsidUpgrade && !needsCidrUpgrade) {
    return { normalized: branch, upgraded: false };
  }
  return {
    upgraded: true,
    normalized: {
      ...branch,
      wifi_ssid: needsSsidUpgrade ? OFFICIAL_OFFICE_WIFI.ssid : currentSsid,
      wifi_bssid: branch.wifi_bssid || OFFICIAL_OFFICE_WIFI.referenceStationMac,
      office_ip_cidr: needsCidrUpgrade ? OFFICIAL_OFFICE_WIFI.defaultAllowedCidr : currentCidr,
    },
  };
}

/** Normalizes SSID comparisons (case-trimmed exact match for Betterway_Mortgage). */
export function isAllowedOfficeWifiSsid(reportedSsid: string | null | undefined, configuredSsid?: string | null): boolean {
  const rawExpected = isLegacyPlaceholderSsid(configuredSsid)
    ? OFFICIAL_OFFICE_WIFI.ssid
    : String(configuredSsid).trim();
  const actual = String(reportedSsid || '').trim().replace(/^"(.*)"$/, '$1');
  if (!actual) return true; // Browsers cannot read Wi-Fi SSID directly; IP CIDR enforces network lock for web clients.
  return actual.toLowerCase() === rawExpected.toLowerCase();
}

export function formatOfficeNetworkSummary(ssid?: string | null, cidr?: string | null): string {
  const name = isLegacyPlaceholderSsid(ssid) ? OFFICIAL_OFFICE_WIFI.ssid : String(ssid).trim();
  const net = cidr?.trim() || OFFICIAL_OFFICE_WIFI.lanCidr;
  return `${name} · ${OFFICIAL_OFFICE_WIFI.bandChannel} · Gateway ${OFFICIAL_OFFICE_WIFI.gatewayIp} (${net})`;
}
