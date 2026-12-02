'use strict';

// Проверка защиты, добавленной по отчёту аудита: заголовки, отдача файлов,
// лимит запросов к API. Запуск: npm test

const { test, before, after } = require('node:test');
const assert = require('node:assert');
const { spawn } = require('node:child_process');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const PORT = 3400 + Math.floor(Math.random() * 300);
const BASE = `http://127.0.0.1:${PORT}`;

let child = null;

async function waitForServer() {
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(BASE + '/');
      if (res.status === 200) return;
    } catch { /* сервер ещё стартует */ }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  throw new Error('Сервер не ответил за 15 секунд');
}

before(async () => {
  child = spawn(process.execPath, ['server.js'], {
    cwd: ROOT,
    env: Object.assign({}, process.env, { PORT: String(PORT), HOST: '127.0.0.1' }),
    stdio: 'ignore'
  });
  await waitForServer();
});

after(() => {
  if (child) child.kill();
});

test('главная страница отдаётся, заголовки безопасности на месте', async () => {
  const res = await fetch(BASE + '/');
  assert.equal(res.status, 200);

  // при запуске открывается страница входа/регистрации (index.html)
  assert.match(await res.text(), /Регистрация личного кабинета/);

  const csp = res.headers.get('content-security-policy') || '';
  assert.match(csp, /default-src 'self'/);
  assert.match(csp, /style-src 'self'/);
  assert.doesNotMatch(csp, /unsafe-inline/);
  assert.match(csp, /frame-ancestors 'none'/);
  assert.equal(res.headers.get('x-frame-options'), 'DENY');
  assert.equal(res.headers.get('referrer-policy'), 'no-referrer');
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');

  // CORS-заголовок убран: чужой сайт не должен читать ответы API
  assert.equal(res.headers.get('access-control-allow-origin'), null);
});

test('source map и прочие лишние типы не отдаются', async () => {
  const res = await fetch(BASE + '/bootstrap/css/bootstrap.css.map');
  assert.equal(res.status, 404);
});

test('неиспользуемый JS Bootstrap не отдаётся', async () => {
  const res = await fetch(BASE + '/bootstrap/js/bootstrap.bundle.js');
  assert.equal(res.status, 404);
});

test('обход каталога через кодированный путь блокируется', async () => {
  // %2f внутри сегмента не нормализуется URL-парсером и доходит до сервера
  const res = await fetch(BASE + '/assets/%2e%2e%2fserver.js');
  assert.equal(res.status, 400);

  // а сам server.js в раздаче отсутствует
  const direct = await fetch(BASE + '/server.js');
  assert.equal(direct.status, 404);
});

test('страница поддержки отдаётся', async () => {
  const res = await fetch(BASE + '/support.html');
  assert.equal(res.status, 200);
  const html = await res.text();
  assert.match(html, /Обращение в поддержку/);
  assert.match(html, /assets\/support\.js/);
});

test('HEAD отдаёт заголовки без тела', async () => {
  const res = await fetch(BASE + '/', { method: 'HEAD' });
  assert.equal(res.status, 200);
  assert.ok(Number(res.headers.get('content-length')) > 0);
  assert.equal((await res.text()).length, 0);
});

test('POST отклоняется', async () => {
  const res = await fetch(BASE + '/', { method: 'POST' });
  assert.equal(res.status, 405);
});

test('API ограничивает частоту запросов', async () => {
  let last = 0;
  for (let i = 0; i < 31; i += 1) {
    const res = await fetch(BASE + '/api/arshin?number=x');
    last = res.status;
    if (i < 30) assert.equal(last, 400);
  }
  assert.equal(last, 429);
});
