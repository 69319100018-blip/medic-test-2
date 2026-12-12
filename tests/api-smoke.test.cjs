'use strict';

const assert = require('node:assert/strict');
const { after, before, test } = require('node:test');

process.env.JWT_SECRET = 'test-only-secret-for-local-smoke-tests-32-chars';
process.env.ALLOWED_ORIGINS = '';
delete process.env.DATABASE_URL;

const app = require('../api/index.js');
const { createLocalServer } = require('../server-local/server.js');

let apiServer;
let localServer;
let apiUrl;
let localUrl;

function listen(serverFactory) {
  return new Promise((resolve, reject) => {
    const server = serverFactory();
    server.once('error', reject);
    server.once('listening', () => {
      const address = server.address();
      resolve({ server, url: `http://127.0.0.1:${address.port}` });
    });
  });
}

function close(server) {
  if (!server) return Promise.resolve();
  return new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
}

before(async () => {
  const api = await listen(() => app.listen(0, '127.0.0.1'));
  apiServer = api.server;
  apiUrl = api.url;

  const local = await listen(() => createLocalServer({ port: 0, host: '127.0.0.1' }));
  localServer = local.server;
  localUrl = local.url;
});

after(async () => {
  await Promise.all([close(apiServer), close(localServer)]);
});

test('protected API rejects requests without a bearer token', async () => {
  const response = await fetch(`${apiUrl}/api/users`);
  assert.equal(response.status, 401);
  assert.equal((await response.json()).error, 'ต้องเข้าสู่ระบบก่อน');
});

test('health reports unavailable database without leaking connection details', async () => {
  const response = await fetch(`${apiUrl}/api/health`);
  assert.equal(response.status, 503);
  assert.equal((await response.json()).ok, false);
});

test('login fails closed when the database is not configured', async () => {
  const response = await fetch(`${apiUrl}/api/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username: 'test-user', password: 'not-a-real-password' })
  });
  assert.equal(response.status, 503);
});

test('CORS does not grant access to an unconfigured origin', async () => {
  const response = await fetch(`${apiUrl}/api/health`, {
    headers: { Origin: 'https://untrusted.example' }
  });
  assert.equal(response.headers.get('access-control-allow-origin'), null);
});

test('browser API client uses same-origin URLs when served by the local server', async () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const source = fs.readFileSync(path.join(__dirname, '..', 'js', 'api-client.js'), 'utf8');
  assert.match(source, /const API_BASE = window\.location\.protocol === 'file:' \? 'http:\/\/localhost:3000' : '';/);
});

test('local runtime serves the frontend from the shared API app', async () => {
  const response = await fetch(`${localUrl}/`);
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type') || '', /text\/html/);
  assert.match(await response.text(), /Medic|login|เข้าสู่ระบบ/i);
});

test('local runtime does not expose source, environment, or package metadata', async () => {
  for (const pathname of ['/api/index.js', '/server-local/env.example', '/package.json', '/schema.sql']) {
    const response = await fetch(`${localUrl}${pathname}`);
    assert.equal(response.status, 404, pathname);
  }
});


test('fund withdrawals use explicit numeric casts and the available cash allocation', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const source = fs.readFileSync(path.join(__dirname, '..', 'api', 'index.js'), 'utf8');
  assert.ok(source.includes('0::numeric - ${amt}::numeric'));
  assert.ok(source.includes("cash >= ${amt}::numeric"));
  assert.ok(source.includes("total_income = total_income + CASE"));
});

test('stock item IDs accept numeric database IDs and status changes persist through the API', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const apiSource = fs.readFileSync(path.join(__dirname, '..', 'api', 'index.js'), 'utf8');
  const appSource = fs.readFileSync(path.join(__dirname, '..', 'js', 'app.js'), 'utf8');
  assert.ok(apiSource.includes('if (!/^[1-9]\\d{0,18}$/.test(id))'));
  assert.ok(appSource.includes('function renderStockWithdrawals()'));
  assert.ok(appSource.includes('await apiUpdateStock(id, { manualStatus: newStatus });'));
  assert.ok(appSource.includes('await apiLoadStockWithdrawals()'));
});


test('calendar write permissions include deputy director and higher roles only', () => {
  const { canManageCalendar } = require('../api/calendar-permissions');
  assert.equal(canManageCalendar({ role: 'รองผู้อำนวยการแพทย์' }), true);
  assert.equal(canManageCalendar({ role: 'ผู้อำนวยการแพทย์' }), true);
  assert.equal(canManageCalendar({ role: 'แอดมินแพทย์' }), true);
  assert.equal(canManageCalendar({ role: 'นักเรียนแพทย์' }), false);
  assert.equal(canManageCalendar({ role: 'แพทย์' }), false);
  assert.equal(canManageCalendar({ role: 'นักเรียนแพทย์', isAdmin: true }), true);
});

test('calendar uses Thailand time consistently and unused Discord actions are removed', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const api = fs.readFileSync(path.join(__dirname, '..', 'api', 'index.js'), 'utf8');
  const app = fs.readFileSync(path.join(__dirname, '..', 'js', 'app.js'), 'utf8');
  const client = fs.readFileSync(path.join(__dirname, '..', 'js', 'api-client.js'), 'utf8');
  const html = fs.readFileSync(path.join(__dirname, '..', 'dashboard.html'), 'utf8');

  assert.doesNotMatch(api, /DISCORD_WEBHOOK_ACTIVITY|notifyDiscordActivity|notifyDiscordEmailDirectory|sync-google-emails/);
  assert.doesNotMatch(app, /syncGoogleEmailDirectoryToDiscord|btnGoogleSheetsEmailSync/);
  assert.doesNotMatch(client, /apiSyncGoogleEmailsToDiscord/);
  assert.doesNotMatch(html, /btnGoogleSheetsEmailSync/);

  assert.ok(app.includes("const CALENDAR_TIME_ZONE = 'Asia/Bangkok'"));
  assert.match(app, /timeZone: CALENDAR_TIME_ZONE/);
  assert.ok(app.includes('calendarMonthDate(year, month, day)'));
  assert.ok(app.includes('getUTCFullYear()'));
  assert.ok(app.includes('getUTCMonth()'));
  assert.ok(app.includes("hourCycle: 'h23', timeZone: 'Asia/Bangkok'"));
  assert.ok(app.includes('น.'));
  assert.match(html, /calendarEventStart.*type="time" lang="th-TH"/);
  assert.match(html, /calendarEventEnd.*type="time" lang="th-TH"/);
  assert.ok(html.includes('ยึดตามประเทศไทย (UTC+7)'));
  assert.ok(api.includes("const timeZone = 'Asia/Bangkok'"));
  // Calendar date/time values are Thai wall-clock DATE/TIME fields, not UTC instants.
  assert.ok(api.includes('${event.date}::date'));
  assert.ok(api.includes('${event.startTime}::time'));
});
test('calendar API requires authentication and guards all write routes', async () => {
  const read = await fetch(`${apiUrl}/api/calendar-events?from=2026-11-01&to=2026-11-30`);
  const create = await fetch(`${apiUrl}/api/calendar-events`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ date: '2026-11-25', title: 'ประชุมทีม' })
  });
  assert.equal(read.status, 401);
  assert.equal(create.status, 401);
  const fs = require('node:fs');
  const path = require('node:path');
  const source = fs.readFileSync(path.join(__dirname, '..', 'api', 'index.js'), 'utf8');
  assert.match(source, /app\.post\('\/api\/calendar-events', authRequired, calendarManagerRequired/);
  assert.match(source, /app\.patch\('\/api\/calendar-event', authRequired, calendarManagerRequired/);
  assert.match(source, /app\.delete\('\/api\/calendar-event', authRequired, calendarManagerRequired/);
});


test('leave approval permissions start at deputy director and above', () => {
  const { canApproveLeave } = require('../api/leave-permissions');
  assert.equal(canApproveLeave({ role: 'รองผู้อำนวยการแพทย์' }), true);
  assert.equal(canApproveLeave({ role: 'ผู้อำนวยการแพทย์' }), true);
  assert.equal(canApproveLeave({ role: 'รอง.ผู้อำนวยการ' }), true);
  assert.equal(canApproveLeave({ role: 'ผอ.แพทย์' }), true);
  assert.equal(canApproveLeave({ role: 'แอดมินแพทย์', isAdmin: true }), true);
  assert.equal(canApproveLeave({ role: 'แพทย์' }), false);
  assert.equal(canApproveLeave({ role: 'นักเรียนแพทย์' }), false);
  assert.equal(canApproveLeave({ role: 'ผู้ช่วยผู้อำนวยการ' }), false);
});

test('leave request routes require authentication and protect approval actions', async () => {
  const read = await fetch(`${apiUrl}/api/leave-requests`);
  const create = await fetch(`${apiUrl}/api/leave-requests`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ leaveType: 'ลากิจ', startDate: '2026-11-26', endDate: '2026-11-26', reason: 'ธุระส่วนตัว' })
  });
  const decide = await fetch(`${apiUrl}/api/leave-request`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id: '1', status: 'approved' })
  });
  assert.equal(read.status, 401);
  assert.equal(create.status, 401);
  assert.equal(decide.status, 401);
  const fs = require('node:fs');
  const path = require('node:path');
  const source = fs.readFileSync(path.join(__dirname, '..', 'api', 'index.js'), 'utf8');
  assert.match(source, /app\.get\('\/api\/leave-requests', authRequired/);
  assert.match(source, /app\.post\('\/api\/leave-requests', authRequired/);
  assert.match(source, /app\.patch\('\/api\/leave-request', authRequired, leaveApproverRequired/);
  assert.match(source, /status = 'pending'/);
  assert.match(source, /เหตุผลที่ไม่อนุมัติอย่างน้อย 3 ตัวอักษร/);
});


test('current on-duty roster is authenticated and only queries open shifts for today', async () => {
  const response = await fetch(`${apiUrl}/api/on-duty`);
  assert.equal(response.status, 401);
  const fs = require('node:fs');
  const path = require('node:path');
  const source = fs.readFileSync(path.join(__dirname, '..', 'api', 'index.js'), 'utf8');
  const routeStart = source.indexOf("app.get('/api/on-duty'");
  const routeEnd = source.indexOf("// ---------- Shifts ----------", routeStart);
  assert.ok(routeStart >= 0 && routeEnd > routeStart);
  const route = source.slice(routeStart, routeEnd);
  assert.match(route, /authRequired/);
  assert.match(route, /s\.duration IS NULL/);
  assert.match(route, /s\.type = 'เข้าเวร'/);
  assert.match(route, /s\.date_th = \$\{today\}/);
  assert.match(route, /INNER JOIN public\.users/);
  assert.doesNotMatch(route, /password_hash|review_note/);
});


test('security headers deny framing, inline scripts and cacheable API responses', async () => {
  const response = await fetch(`${apiUrl}/api/health`);
  const csp = response.headers.get('content-security-policy') || '';
  assert.match(csp, /default-src 'self'/);
  assert.match(csp, /object-src 'none'/);
  assert.match(csp, /frame-ancestors 'none'/);
  assert.match(csp, /script-src 'self' https:\/\/cdn\.jsdelivr\.net/);
  assert.doesNotMatch(csp, /script-src[^;]*unsafe-inline/);
  assert.equal(response.headers.get('x-frame-options'), 'DENY');
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(response.headers.get('referrer-policy'), 'no-referrer');
  assert.match(response.headers.get('cache-control') || '', /no-store/);
});

test('logout is protected and sessions are revocable server-side', async () => {
  const response = await fetch(`${apiUrl}/api/logout`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{}'
  });
  assert.equal(response.status, 401);
  const source = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'api', 'index.js'), 'utf8');
  assert.match(source, /event_type = 'auth_session_issued'/);
  assert.match(source, /event_type = 'auth_session_revoked'/);
  assert.match(source, /jwtid: crypto\.randomUUID\(\)/);
  assert.match(source, /issuer: JWT_ISSUER/);
  assert.match(source, /audience: JWT_AUDIENCE/);
  assert.match(source, /maxAge: JWT_EXPIRES/);
});

test('active username bans are checked on every authenticated API request', () => {
  const source = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'api', 'index.js'), 'utf8');
  assert.match(source, /b\.username = u\.username/);
  assert.match(source, /AS "isBanned"/);
  assert.match(source, /if \(user\.isBanned\)/);
});

test('client security telemetry is audit-only and cannot create bans', () => {
  const source = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'api', 'index.js'), 'utf8');
  const start = source.indexOf("app.post('/api/security-event'");
  const end = source.indexOf("app.get('/api/health'", start);
  const route = source.slice(start, end);
  assert.match(route, /securityEventLimiter/);
  assert.match(route, /allowedEventTypes/);
  assert.doesNotMatch(route, /INSERT INTO security_bans/);
});

test('DevTools traps are not loaded by application pages', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  for (const file of ['index.html', 'register.html', 'dashboard.html']) {
    const html = fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
    assert.doesNotMatch(html, /js\/anti-devtools\.js/);
  }
  const anti = fs.readFileSync(path.join(__dirname, '..', 'js', 'anti-devtools.js'), 'utf8');
  assert.doesNotMatch(anti, /debugger;/);
  assert.doesNotMatch(anti, /hardKick\(/);
});

test('Vercel static responses have browser security headers', () => {
  const config = JSON.parse(require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'vercel.json'), 'utf8'));
  const headers = config.headers[0].headers;
  const values = Object.fromEntries(headers.map((entry) => [entry.key, entry.value]));
  assert.match(values['Strict-Transport-Security'], /max-age=31536000/);
  assert.equal(values['X-Frame-Options'], 'DENY');
  assert.equal(values['Referrer-Policy'], 'no-referrer');
  assert.match(values['Content-Security-Policy'], /frame-ancestors 'none'/);
  assert.match(values['Permissions-Policy'], /camera=\(\)/);
});


test('persistent login throttling does not let an attacker lock a username from unrelated IPs', () => {
  const source = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'api', 'index.js'), 'utf8');
  assert.match(source, /username = \$\{uname\} AND ip_address = \$\{ipLogin\} AND created_at > NOW\(\) - INTERVAL '15 minutes'/);
  assert.match(source, /userIpFailures >= 8 \|\| ipFailures >= 50/);
  assert.doesNotMatch(source, /AS "userFailures"/);
});


test('personal Google Sheets integration is removed and manual attendance is restricted to directors/admins', async () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const api = fs.readFileSync(path.join(__dirname, '..', 'api', 'index.js'), 'utf8');
  const app = fs.readFileSync(path.join(__dirname, '..', 'js', 'app.js'), 'utf8');
  const client = fs.readFileSync(path.join(__dirname, '..', 'js', 'api-client.js'), 'utf8');
  const bridge = fs.readFileSync(path.join(__dirname, '..', 'js', 'neon-bridge.js'), 'utf8');
  const html = fs.readFileSync(path.join(__dirname, '..', 'dashboard.html'), 'utf8');
  const config = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'vercel.json'), 'utf8'));
  const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));

  assert.doesNotMatch(api, /registerGoogleSheetsRoutes|safeGoogleQueueShift|safeGoogleRefreshUserSheets|GOOGLE_OAUTH|google_sheets|google-sheets/);
  assert.doesNotMatch(app, /Google Sheets|googleSheets|apiLoadAdminSheets|payroll-sheet-link|apiGoogleSheets/);
  assert.doesNotMatch(client, /apiGoogleSheets|apiLoadAdminSheets|google-sheets/);
  assert.ok(!bridge.includes('apiCheckIn('));
  assert.ok(!bridge.includes('apiCheckOut('));
  assert.ok(!bridge.includes('handleCheckIn = async'));
  assert.ok(!bridge.includes('handleCheckOut = async'));
  assert.doesNotMatch(html, /googleSheetsPanel|Google Sheets ส่วนตัว|google-sheets-panel/);
  assert.ok(!config.crons?.some((cron) => String(cron.path).includes('google-sheets')));
  assert.equal(pkg.dependencies['@vercel/functions'], undefined);
  assert.match(html, /id="manualAttendancePanel"/);
  assert.match(html, /id="manualAttendanceForm"/);
  assert.match(html, /id="manualAttendanceUser"/);
  assert.ok(api.includes("app.post('/api/shift-checkin', authRequired, attendanceManagerRequired"));
  assert.ok(api.includes("app.post('/api/shift-checkout', authRequired, attendanceManagerRequired"));
  assert.ok(api.includes('function isAttendanceManager(user)'));
  assert.ok(api.includes("new Set(['ผู้อำนวยการแพทย์', 'ผู้อำนวยการ', 'ผอหมอ', 'ผอแพทย์'])"));
  assert.ok(app.includes("['ผู้อำนวยการแพทย์', 'ผู้อำนวยการ', 'ผอหมอ', 'ผอแพทย์']"));
  assert.ok(api.includes("return !!user?.isAdmin || directorRoles.has(role)"));
  assert.ok(api.includes('recorded_by AS "recordedBy"'));
  assert.ok(api.includes('recorded_by)'));
  assert.ok(api.includes("timeZone: 'Asia/Bangkok'"));

  const responses = await Promise.all([
    fetch(`${apiUrl}/api/shift-checkin`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'doctor', date: '2026-12-12', time: '09:00' }) }),
    fetch(`${apiUrl}/api/shift-checkout`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'doctor', date: '2026-12-12', time: '17:00' }) })
  ]);
  for (const response of responses) assert.equal(response.status, 401);
});

test('dashboard polls only visible data every ten seconds without a full page reload', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const app = fs.readFileSync(path.join(__dirname, '..', 'js', 'app.js'), 'utf8');
  assert.match(app, /DASHBOARD_AUTO_REFRESH_MS = 10000/);
  assert.match(app, /setInterval\(refreshActiveDashboardData, DASHBOARD_AUTO_REFRESH_MS\)/);
  assert.match(app, /document\.visibilityState === 'hidden'/);
  assert.match(app, /dashboardRefreshShouldPause/);
  assert.match(app, /currentDutyRefreshInterval = setInterval\(loadCurrentDuty, DASHBOARD_AUTO_REFRESH_MS\)/);
  assert.doesNotMatch(app, /window\.location\.reload\(/);
});
