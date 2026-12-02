'use strict';

// Мини-сервер: раздаёт фронтенд и проксирует запросы в ФГИС «Аршин».


const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = __dirname;
const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '127.0.0.1';
const ARSHIN_LIST = 'https://fgis.gost.ru/fundmetrology/cm/xcdb/mit24/list';
const CACHE_TTL = 30 * 60 * 1000;
const CACHE_MAX = 500;
const RATE_WINDOW_MS = 60 * 1000;
const RATE_MAX = 30;

const cache = new Map();
const hits = new Map();

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2'
};

// Отдаём только нужные фронтенду типы: .map и прочее наружу не уходят.
const ALLOWED_EXT = new Set(Object.keys(MIME));

function securityHeaders(res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Permissions-Policy', 'geolocation=(), microphone=(), camera=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
  res.setHeader('Content-Security-Policy', [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self'",
    "img-src 'self' data:",
    "font-src 'self'",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'"
  ].join('; '));
}

function allowApi(ip) {
  const now = Date.now();
  let rec = hits.get(ip);
  if (!rec || now > rec.reset) {
    rec = { count: 0, reset: now + RATE_WINDOW_MS };
    hits.set(ip, rec);
  }
  rec.count += 1;
  if (hits.size > 10000) hits.clear();
  return rec.count <= RATE_MAX;
}

function monthsText(months) {
  if (!months) return '';
  if (months % 12 === 0) return months / 12 + ' г.';
  return months + ' мес.';
}

function normalize(doc) {
  let mpiMonths = 0;
  try {
    mpiMonths = Number(JSON.parse(doc.j_mpis || '[]')[0]?.mpi) || 0;
  } catch { /* необязательное */ }

  let approvedAt = '';
  try {
    const history = JSON.parse(doc.j_history || '[]');
    approvedAt = String(history[0]?.ver_date_start || '').slice(0, 10);
  } catch { /* необязательное */ }

  const notation = doc.notation && doc.notation !== 'Нет данных' ? doc.notation : '';

  return {
    number: doc.number,
    title: doc.title || '',
    notation,
    manufacturer: doc.manufacturers || '',
    mpi: monthsText(mpiMonths),
    approvedAt,
    isActual: doc.is_actual !== false,
    uuid: doc.mit_uuid || ''
  };
}

async function lookupArshin(number) {
  const cached = cache.get(number);
  if (cached && Date.now() - cached.at < CACHE_TTL) return cached.value;

  const url = `${ARSHIN_LIST}?rows=10&fl=*&q=${encodeURIComponent(number)}`;
  let res;
  try {
    res = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', Accept: 'application/json' },
      signal: AbortSignal.timeout(15000)
    });
  } catch (err) {
    throw Object.assign(new Error('ФГИС «Аршин» не отвечает. Попробуйте позже.'), { status: 504 });
  }
  if (!res.ok) {
    throw Object.assign(new Error('ФГИС «Аршин» вернул ошибку ' + res.status + '.'), { status: 502 });
  }

  const json = await res.json().catch(() => null);
  const docs = (json && json.response && json.response.docs) || [];
  const exact = docs.find((d) => String(d.number).toLowerCase() === number.toLowerCase());

  const value = exact
    ? { found: true, item: normalize(exact), source: 'ФГИС «Аршин»' }
    : { found: false, suggestions: docs.slice(0, 3).map((d) => d.number).filter(Boolean) };

  cache.set(number, { at: Date.now(), value });
  if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value);
  return value;
}

function json(res, status, payload) {
  const body = Buffer.from(JSON.stringify(payload), 'utf8');
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': body.length,
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

function sendText(res, status, text) {
  res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end(text);
}

async function handleApi(req, res, url) {
  const ip = req.socket.remoteAddress || 'local';
  if (!allowApi(ip)) {
    return json(res, 429, { error: 'Слишком много запросов. Подождите минуту.' });
  }

  if (url.pathname !== '/api/arshin') return json(res, 404, { error: 'Метод API не найден.' });

  const number = String(url.searchParams.get('number') || '').trim();
  if (!/^\d{5}-\d{2}$/.test(number)) {
    return json(res, 400, { error: 'Регистрационный номер указывается в формате 12345-06.' });
  }

  try {
    const result = await lookupArshin(number);
    if (!result.found) {
      return json(res, 404, {
        error: 'В реестре утверждённых типов нет номера ' + number + '.',
        suggestions: result.suggestions
      });
    }
    return json(res, 200, { source: result.source, item: result.item });
  } catch (err) {
    return json(res, err.status || 502, { error: err.message });
  }
}

function serveStatic(req, res, pathname) {
  let rel;
  try {
    rel = decodeURIComponent(pathname.replace(/^\/+/, ''));
  } catch {
    return sendText(res, 400, 'Некорректный путь');
  }
  if (!rel) rel = 'index.html';
  if (rel.includes('..') || rel.includes('\0')) return sendText(res, 400, 'Некорректный путь');

  const allowed =
    rel === 'index.html' ||
    rel === 'main.html' ||
    rel === 'support.html' ||
    rel.startsWith('assets/') ||
    // JS Bootstrap в проекте не подключён — не отдаём его и source maps
    (rel.startsWith('bootstrap/') && !rel.startsWith('bootstrap/js/'));
  if (!allowed) return sendText(res, 404, 'Страница не найдена');
  if (!ALLOWED_EXT.has(path.extname(rel).toLowerCase())) return sendText(res, 404, 'Страница не найдена');

  const abs = path.join(ROOT, rel);
  if (!abs.startsWith(ROOT + path.sep)) return sendText(res, 400, 'Некорректный путь');

  fs.stat(abs, (err, stat) => {
    if (err || !stat.isFile()) return sendText(res, 404, 'Страница не найдена');
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(abs)] || 'application/octet-stream',
      'Content-Length': stat.size,
      'Cache-Control': 'no-cache'
    });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(abs).on('error', () => res.destroy()).pipe(res);
  });
}

const server = http.createServer(async (req, res) => {
  securityHeaders(res);
  try {
    let url;
    try {
      url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    } catch {
      return sendText(res, 400, 'Некорректный запрос');
    }
    if (url.pathname.startsWith('/api/')) return await handleApi(req, res, url);
    if (req.method !== 'GET' && req.method !== 'HEAD') return sendText(res, 405, 'Метод не поддерживается');
    serveStatic(req, res, url.pathname);
  } catch (err) {
    console.error(err);
    if (!res.headersSent) sendText(res, 500, 'Внутренняя ошибка сервера');
    else res.end();
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Личный кабинет: http://${HOST}:${PORT}`);
  console.log('Данные по рег. номеру — из ФГИС «Аршин» (fgis.gost.ru)');
});
