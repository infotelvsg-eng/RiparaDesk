import test from 'node:test';
import assert from 'node:assert/strict';
import type os from 'node:os';
import {
  extractLanIpv4Addresses,
  formatLanStartupBanner,
  resolveSmartphoneBaseOrigin,
} from './lan';

function makeIface(
  address: string,
  family: 'IPv4' | 'IPv6' = 'IPv4',
  internal = false
): os.NetworkInterfaceInfo {
  return {
    address,
    netmask: family === 'IPv4' ? '255.255.255.0' : 'ffff:ffff:ffff:ffff::',
    family,
    mac: '00:00:00:00:00:00',
    internal,
    cidr: `${address}/24`,
  } as os.NetworkInterfaceInfo;
}

test('extractLanIpv4Addresses filters loopback, IPv6, link-local and prioritizes 192.168 LAN IPs', () => {
  const result = extractLanIpv4Addresses({
    lo: [makeIface('127.0.0.1', 'IPv4', true), makeIface('::1', 'IPv6', true)],
    apipa: [makeIface('169.254.10.20', 'IPv4', false)],
    docker0: [makeIface('172.17.0.1', 'IPv4', false)],
    vpn: [makeIface('10.0.0.5', 'IPv4', false)],
    wifi: [
      makeIface('fe80::1', 'IPv6', false),
      makeIface('192.168.1.50', 'IPv4', false),
      makeIface('192.168.1.50', 'IPv4', false),
    ],
  });

  assert.deepEqual(result, ['192.168.1.50', '10.0.0.5', '172.17.0.1']);
});

test('formatLanStartupBanner includes localhost and LAN URLs cleanly', () => {
  const banner = formatLanStartupBanner(3000, ['192.168.1.50'], true);
  assert.match(banner, /http:\/\/localhost:3000/);
  assert.match(banner, /http:\/\/192\.168\.1\.50:3000/);
  assert.match(banner, /Produzione \(LAN\)/);
});

test('formatLanStartupBanner handles empty LAN list gracefully', () => {
  const banner = formatLanStartupBanner(3000, [], false);
  assert.match(banner, /http:\/\/localhost:3000/);
  assert.match(banner, /Nessun indirizzo IPv4 di rete rilevato/);
});

test('extractLanIpv4Addresses prioritizes physical Wi-Fi/Ethernet over Windows vEthernet/WSL', () => {
  const result = extractLanIpv4Addresses({
    'vEthernet (WSL)': [makeIface('192.168.56.1', 'IPv4', false)],
    'Wi-Fi': [makeIface('192.168.1.42', 'IPv4', false)],
  });
  assert.equal(result[0], '192.168.1.42');
  assert.equal(result[1], '192.168.56.1');
});

test('resolveSmartphoneBaseOrigin replaces 127.0.0.1/localhost with LAN IP and preserves public origins', () => {
  assert.equal(
    resolveSmartphoneBaseOrigin({
      requestOrigin: 'http://127.0.0.1:3000',
      lanIps: ['192.168.1.42'],
      port: 3000,
    }),
    'http://192.168.1.42:3000'
  );
  assert.equal(
    resolveSmartphoneBaseOrigin({
      requestOrigin: 'https://riparadesk.example.com',
      lanIps: ['192.168.1.42'],
      port: 3000,
    }),
    'https://riparadesk.example.com'
  );
  assert.equal(
    resolveSmartphoneBaseOrigin({
      requestOrigin: 'http://127.0.0.1:3000',
      publicAppUrl: 'https://negozio.mio-dominio.it/',
      lanIps: ['192.168.1.42'],
      port: 3000,
    }),
    'https://negozio.mio-dominio.it'
  );
});
