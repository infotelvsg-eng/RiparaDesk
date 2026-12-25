import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import {
  buildPatternSessionUrls,
  createRemoteCustomerGatewayServer,
  isAllowedRemoteCustomerRequest,
  isPrivateOrLocalHostname,
  normalizePublicBaseUrl,
  REMOTE_CLIENT_IP_HEADER,
  REMOTE_GATEWAY_SECRET_HEADER,
} from './remoteTunnel';

const VALID_TOKEN = 'AbCdEfGhIjKlMnOpQrStUvWxYz012345';

test('isPrivateOrLocalHostname classifies local/LAN hosts vs public domains', () => {
  assert.equal(isPrivateOrLocalHostname('localhost'), true);
  assert.equal(isPrivateOrLocalHostname('127.0.0.1'), true);
  assert.equal(isPrivateOrLocalHostname('::1'), true);
  assert.equal(isPrivateOrLocalHostname('192.168.1.42'), true);
  assert.equal(isPrivateOrLocalHostname('10.0.0.15'), true);
  assert.equal(isPrivateOrLocalHostname('172.16.5.2'), true);
  assert.equal(isPrivateOrLocalHostname('172.31.255.1'), true);
  assert.equal(isPrivateOrLocalHostname('169.254.10.20'), true);
  assert.equal(isPrivateOrLocalHostname('riparadesk.local'), true);
  assert.equal(isPrivateOrLocalHostname('pc-banco'), true);

  assert.equal(isPrivateOrLocalHostname('172.15.0.1'), false);
  assert.equal(isPrivateOrLocalHostname('8.8.8.8'), false);
  assert.equal(isPrivateOrLocalHostname('ripara.mionegozio.it'), false);
  assert.equal(isPrivateOrLocalHostname('shop-alpha-123.trycloudflare.com'), false);
});

test('normalizePublicBaseUrl accepts only http/https origins and strips paths', () => {
  assert.equal(
    normalizePublicBaseUrl('https://ripara.mionegozio.it/some/path/'),
    'https://ripara.mionegozio.it'
  );
  assert.equal(normalizePublicBaseUrl('http://example.com:8080/'), 'http://example.com:8080');
  assert.equal(normalizePublicBaseUrl('javascript:alert(1)'), null);
  assert.equal(normalizePublicBaseUrl('ftp://example.com'), null);
  assert.equal(normalizePublicBaseUrl('   '), null);
  assert.equal(normalizePublicBaseUrl(null), null);
});

test('isAllowedRemoteCustomerRequest allows strictly unlock-pattern customer traffic', () => {
  // Allowed in prod
  assert.equal(isAllowedRemoteCustomerRequest('GET', `/?patternToken=${VALID_TOKEN}`, true), true);
  assert.equal(isAllowedRemoteCustomerRequest('HEAD', `/?patternToken=${VALID_TOKEN}`, true), true);
  assert.equal(
    isAllowedRemoteCustomerRequest('GET', `/api/public/pattern-session/${VALID_TOKEN}`, true),
    true
  );
  assert.equal(
    isAllowedRemoteCustomerRequest('POST', `/api/public/pattern-session/${VALID_TOKEN}`, true),
    true
  );
  assert.equal(isAllowedRemoteCustomerRequest('GET', '/assets/index-abc123.js', true), true);
  assert.equal(isAllowedRemoteCustomerRequest('GET', '/favicon.svg', true), true);

  // Blocked in prod & dev
  assert.equal(isAllowedRemoteCustomerRequest('GET', '/', true), false);
  assert.equal(isAllowedRemoteCustomerRequest('GET', '/?patternToken=tooShort', true), false);
  assert.equal(isAllowedRemoteCustomerRequest('GET', '/api/bootstrap', true), false);
  assert.equal(isAllowedRemoteCustomerRequest('POST', '/api/auth/login', true), false);
  assert.equal(isAllowedRemoteCustomerRequest('GET', '/api/repairs', true), false);
  assert.equal(isAllowedRemoteCustomerRequest('GET', '/api/customers', true), false);
  assert.equal(
    isAllowedRemoteCustomerRequest('GET', `/api/public/signature-session/${VALID_TOKEN}`, true),
    false
  );
  assert.equal(isAllowedRemoteCustomerRequest('GET', '/ws', true), false);
  assert.equal(
    isAllowedRemoteCustomerRequest('DELETE', `/api/public/pattern-session/${VALID_TOKEN}`, true),
    false
  );
  assert.equal(isAllowedRemoteCustomerRequest('GET', '/assets/../../server.ts', true), false);
  assert.equal(isAllowedRemoteCustomerRequest('GET', '/assets/%2e%2e/server.ts', true), false);
  assert.equal(isAllowedRemoteCustomerRequest('GET', '/src/App.tsx', true), false);
  assert.equal(isAllowedRemoteCustomerRequest('GET', '/@vite/client', true), false);

  // Dev-only frontend module paths
  assert.equal(isAllowedRemoteCustomerRequest('GET', '/src/App.tsx', false), true);
  assert.equal(isAllowedRemoteCustomerRequest('GET', '/@vite/client', false), true);
  assert.equal(isAllowedRemoteCustomerRequest('POST', '/src/App.tsx', false), false);
  assert.equal(isAllowedRemoteCustomerRequest('GET', '/server/remoteTunnel.ts', false), false);
});

test('buildPatternSessionUrls resolves tunnel, public origin, and LAN fallback modes', () => {
  const withTunnel = buildPatternSessionUrls({
    token: VALID_TOKEN,
    requestOrigin: 'http://192.168.1.10:3000',
    lanIp: '192.168.1.10',
    port: 3000,
    tunnelBaseUrl: 'https://test-shop.trycloudflare.com',
  });
  assert.equal(withTunnel.remoteMode, 'tunnel');
  assert.equal(
    withTunnel.remoteUrl,
    `https://test-shop.trycloudflare.com/?patternToken=${VALID_TOKEN}`
  );
  assert.equal(withTunnel.lanUrl, `http://192.168.1.10:3000/?patternToken=${VALID_TOKEN}`);
  assert.equal(withTunnel.primaryUrl, withTunnel.remoteUrl);

  const withExplicitPublic = buildPatternSessionUrls({
    token: VALID_TOKEN,
    requestOrigin: 'http://localhost:3000',
    lanIp: '192.168.1.10',
    port: 3000,
    configuredPublicOrigin: 'https://ripara.mionegozio.it/',
    tunnelBaseUrl: 'https://ignored.trycloudflare.com',
  });
  assert.equal(withExplicitPublic.remoteMode, 'public_origin');
  assert.equal(
    withExplicitPublic.remoteUrl,
    `https://ripara.mionegozio.it/?patternToken=${VALID_TOKEN}`
  );

  const withPublicHttpsOrigin = buildPatternSessionUrls({
    token: VALID_TOKEN,
    requestOrigin: 'https://gestionale.mionegozio.it',
    port: 3000,
  });
  assert.equal(withPublicHttpsOrigin.remoteMode, 'public_origin');
  assert.equal(
    withPublicHttpsOrigin.remoteUrl,
    `https://gestionale.mionegozio.it/?patternToken=${VALID_TOKEN}`
  );

  const lanFallback = buildPatternSessionUrls({
    token: VALID_TOKEN,
    requestOrigin: 'http://192.168.1.10:3000',
    lanIp: '192.168.1.10',
    port: 3000,
    tunnelBaseUrl: null,
    remoteError: 'Offline',
  });
  assert.equal(lanFallback.remoteMode, 'lan_only');
  assert.equal(lanFallback.remoteUrl, null);
  assert.equal(lanFallback.primaryUrl, `http://192.168.1.10:3000/?patternToken=${VALID_TOKEN}`);
  assert.equal(lanFallback.remoteError, 'Offline');
});

test('createRemoteCustomerGatewayServer isolates internal shop routes and proxies allowed pattern requests', async () => {
  const upstreamHits: Array<{
    method: string;
    url: string;
    host?: string;
    auth?: string;
    cookie?: string;
    gatewaySecret?: string;
    remoteIp?: string;
    body: string;
  }> = [];

  const upstream = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      upstreamHits.push({
        method: req.method || 'GET',
        url: req.url || '/',
        host: req.headers.host,
        auth: req.headers.authorization,
        cookie: req.headers.cookie,
        gatewaySecret: String(req.headers[REMOTE_GATEWAY_SECRET_HEADER] || ''),
        remoteIp: String(req.headers[REMOTE_CLIENT_IP_HEADER] || ''),
        body: Buffer.concat(chunks).toString('utf8'),
      });
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true }));
    });
  });

  await new Promise<void>((resolve) => upstream.listen(0, '127.0.0.1', resolve));
  const upstreamAddr = upstream.address();
  assert(upstreamAddr && typeof upstreamAddr !== 'string');

  const gatewaySecret = 'test-gateway-secret-123';
  const gateway = createRemoteCustomerGatewayServer({
    localPort: upstreamAddr.port,
    isProd: true,
    gatewaySecret,
  });
  await new Promise<void>((resolve) => gateway.listen(0, '127.0.0.1', resolve));
  const gatewayAddr = gateway.address();
  assert(gatewayAddr && typeof gatewayAddr !== 'string');

  const baseUrl = `http://127.0.0.1:${gatewayAddr.port}`;
  try {
    // 1. Blocked routes never reach upstream
    const rootRes = await fetch(`${baseUrl}/`);
    assert.equal(rootRes.status, 403);

    const bootstrapRes = await fetch(`${baseUrl}/api/bootstrap`);
    assert.equal(bootstrapRes.status, 403);

    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'admin', password: 'secret' }),
    });
    assert.equal(loginRes.status, 403);
    assert.equal(upstreamHits.length, 0);

    // 2. Allowed pattern submission proxies cleanly and strips auth/cookie headers
    const submitRes = await fetch(`${baseUrl}/api/public/pattern-session/${VALID_TOKEN}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer stolen-token',
        Cookie: 'sid=stolen',
        'cf-connecting-ip': '203.0.113.42',
      },
      body: JSON.stringify({ pattern: [0, 1, 2, 5] }),
    });
    assert.equal(submitRes.status, 200);
    assert.equal(upstreamHits.length, 1);
    assert.equal(upstreamHits[0].host, `127.0.0.1:${upstreamAddr.port}`);
    assert.equal(upstreamHits[0].auth, undefined);
    assert.equal(upstreamHits[0].cookie, undefined);
    assert.equal(upstreamHits[0].gatewaySecret, gatewaySecret);
    assert.equal(upstreamHits[0].remoteIp, '203.0.113.42');
    assert.deepEqual(JSON.parse(upstreamHits[0].body), { pattern: [0, 1, 2, 5] });

    // 3. Oversized payload rejected with 413
    const hugeRes = await fetch(`${baseUrl}/api/public/pattern-session/${VALID_TOKEN}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ junk: 'x'.repeat(20_000) }),
    });
    assert.equal(hugeRes.status, 413);
    assert.equal(upstreamHits.length, 1);
  } finally {
    await new Promise<void>((resolve) => gateway.close(() => resolve()));
    await new Promise<void>((resolve) => upstream.close(() => resolve()));
  }
});
