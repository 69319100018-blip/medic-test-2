const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('authentication forms are labelled, keyboard reachable and share the award design layer', () => {
  for (const [file,target,ids] of [
    ['index.html','loginForm',['usernameInput','passwordInput']],
    ['register.html','registerForm',['regUsername','regDisplayName','regPassword','regPassword2']]
  ]) {
    const html=read(file);
    assert.ok(html.includes('class="skip-link" href="#'+target+'"'));
    assert.ok(html.includes('id="'+target+'" autocomplete="on" tabindex="-1"'));
    for (const id of ids) {
      assert.ok(html.includes('<label class="form-label" for="'+id+'">'));
      assert.ok(html.includes('id="'+id+'"'));
    }
    assert.match(html,/unslop-polish\.css\?v=20261203-award/);
  }
});

test('dashboard refresh message reflects the real ten-second polling interval', () => {
  const html=read('dashboard.html');
  const app=read('js/app.js');
  assert.match(html,/อัปเดตอัตโนมัติทุก 10 วินาที/);
  assert.doesNotMatch(html,/อัปเดตอัตโนมัติทุก 30 วินาที/);
  assert.match(app,/const DASHBOARD_AUTO_REFRESH_MS = 10000/);
  assert.ok(html.includes('id="currentDutyList" aria-live="polite" aria-atomic="true"'));
});

test('skip navigation, menu state and live music controls have accessible names', () => {
  const html=read('dashboard.html');
  assert.ok(html.includes('href="#workspaceMain"'));
  assert.ok(html.includes('id="workspaceMain" aria-busy="true" tabindex="-1"'));
  assert.ok(html.includes('aria-current="page"'));
  for(const [id,label] of [
    ['musicSeek','ตำแหน่งเพลง'],['musicVolume','ระดับเสียงเพลง'],
    ['musicFileInput','เลือกไฟล์เพลง'],['musicFolderInput','เลือกโฟลเดอร์เพลง']
  ]) assert.ok(html.includes('id="'+id+'" aria-label="'+label+'"'));
  assert.match(read('js/award-nav-a11y.js'),/setAttribute\('aria-current', 'page'\)/);
});

test('shared design tokens enforce visible focus, mobile safe areas and reduced motion', () => {
  const css=read('css/unslop-polish.css');
  assert.match(css,/:focus-visible/);
  assert.match(css,/min-height:44px/);
  assert.match(css,/font-size:16px/);
  assert.match(css,/env\(safe-area-inset/);
  assert.match(css,/prefers-reduced-motion:reduce/);
  assert.match(css,/\.login-bg-video\{display:none!important\}/);
});

test('dark-first startup, Numpad9 theme switch and business logic remain untouched', () => {
  const app=read('js/app.js');
  assert.match(app,/applyDashboardTheme\('dark'\)/);
  assert.match(app,/event\.code !== 'Numpad9'/);
});
