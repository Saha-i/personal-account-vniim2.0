// Локальное хранилище: пользователи, сессия и заявки в localStorage.
// Пароли — PBKDF2-SHA-256 с солью через WebCrypto; FNV-хэш остался только для
// переноса аккаунтов, зарегистрированных до этой версии.

window.Store = (function () {
  'use strict';

  const KEYS = {
    users: 'poverka.users',
    orders: 'poverka.orders',
    support: 'poverka.support',
    session: 'poverka.session'
  };
  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  const MAX_SERIALS = 30;

  function read(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function write(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch {
      return false;
    }
  }

  const digits = (value) => String(value ?? '').replace(/\D/g, '');

  function isValidInn(raw) {
    const inn = digits(raw);
    if (inn.length === 10) {
      const w = [2, 4, 10, 3, 5, 9, 4, 6, 8];
      let sum = 0;
      for (let i = 0; i < 9; i++) sum += Number(inn[i]) * w[i];
      return String(sum % 11 % 10) === inn[9];
    }
    if (inn.length === 12) {
      const w1 = [7, 2, 4, 10, 3, 5, 9, 4, 6, 8];
      const w2 = [3, 7, 2, 4, 10, 3, 5, 9, 4, 6, 8];
      let s1 = 0;
      let s2 = 0;
      for (let i = 0; i < 10; i++) {
        s1 += Number(inn[i]) * w1[i];
        s2 += Number(inn[i]) * w2[i];
      }
      const d11 = s1 % 11 % 10;
      const d12 = (s2 + d11 * w2[10]) % 11 % 10;
      return String(d11) === inn[10] && String(d12) === inn[11];
    }
    return false;
  }

  function normalizePhone(raw) {
    let d = digits(raw);
    if (d.length === 10 && d[0] === '9') d = '7' + d;
    if (d.length === 11 && d[0] === '8') d = '7' + d.slice(1);
    return d.length === 11 && d[0] === '7' ? '+' + d : null;
  }

  /* ---------- пароли: PBKDF2-SHA-256 через WebCrypto ---------- */

  const PASSWORD_ALG = 'pbkdf2-sha256';
  const PBKDF2_ITERATIONS = 600000;

  function cryptoReady() {
    return Boolean(window.crypto && window.crypto.subtle && window.crypto.getRandomValues);
  }

  function randomHex(bytes) {
    const buf = new Uint8Array(bytes);
    window.crypto.getRandomValues(buf);
    return Array.from(buf, (b) => b.toString(16).padStart(2, '0')).join('');
  }

  function hexToBytes(hex) {
    const out = new Uint8Array(hex.length / 2);
    for (let i = 0; i < out.length; i += 1) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
    return out;
  }

  // сравнение без раннего выхода, чтобы не подсказывать хэш по времени ответа
  function timingSafeEqual(a, b) {
    if (a.length !== b.length) return false;
    let diff = 0;
    for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
    return diff === 0;
  }

  async function deriveHash(password, salt, iterations) {
    const key = await window.crypto.subtle.importKey(
      'raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']
    );
    const bits = await window.crypto.subtle.deriveBits(
      { name: 'PBKDF2', hash: 'SHA-256', salt: hexToBytes(salt), iterations }, key, 256
    );
    return Array.from(new Uint8Array(bits), (b) => b.toString(16).padStart(2, '0')).join('');
  }

  async function createPassword(password) {
    const salt = randomHex(16);
    return {
      alg: PASSWORD_ALG,
      iterations: PBKDF2_ITERATIONS,
      salt,
      hash: await deriveHash(password, salt, PBKDF2_ITERATIONS)
    };
  }

  // FNV-1a — только чтобы пустить владельца старого аккаунта и сразу перехэшировать пароль
  function legacyHash(password) {
    let h = 2166136261;
    for (let i = 0; i < password.length; i++) {
      h ^= password.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(16);
  }

  async function verifyPassword(user, password) {
    if (user.password && user.password.alg === PASSWORD_ALG) {
      const hash = await deriveHash(password, user.password.salt, user.password.iterations);
      return timingSafeEqual(hash, user.password.hash);
    }
    if (user.hash) return timingSafeEqual(String(user.hash), legacyHash(password));
    return false;
  }

  function newId() {
    if (window.crypto && window.crypto.randomUUID) return window.crypto.randomUUID();
    return 'u' + Date.now().toString(36) + randomHex(8);
  }

  const publicUser = (user) => ({
    id: user.id,
    email: user.email,
    inn: user.inn,
    name: user.name,
    fullName: user.fullName,
    kpp: user.kpp,
    ogrn: user.ogrn,
    kind: user.kind,
    address: user.address,
    phone: user.phone,
    personName: user.personName || '',
    position: user.position || '',
    authority: user.authority || '',
    mchdNumber: user.mchdNumber || '',
    mchdDate: user.mchdDate || '',
    mchdCenter: user.mchdCenter || '',
    powerFile: user.powerFile ? { name: user.powerFile.name, size: user.powerFile.size } : null
  });

  function todayIso() {
    const now = new Date();
    return now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');
  }

  function isIsoDate(value) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const [y, m, d] = value.split('-').map(Number);
    const date = new Date(y, m - 1, d);
    return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d;
  }

  // МЧД: все три поля заполняются вместе либо не заполняются вовсе
  function cleanMchd(data) {
    const mchdNumber = String(data.mchdNumber || '').trim();
    const mchdDate = String(data.mchdDate || '').trim();
    const mchdCenter = String(data.mchdCenter || '').trim();
    if (!mchdNumber && !mchdDate && !mchdCenter) return { mchd: { mchdNumber: '', mchdDate: '', mchdCenter: '' } };

    if (!mchdNumber) return { error: 'Укажите номер МЧД.', field: 'mchdNumber' };
    if (mchdNumber.length > 64) return { error: 'Номер МЧД — не длиннее 64 символов.', field: 'mchdNumber' };
    if (!isIsoDate(mchdDate)) return { error: 'Укажите дату выдачи МЧД.', field: 'mchdDate' };
    if (mchdDate > todayIso() || mchdDate < '2000-01-01') {
      return { error: 'Дата выдачи МЧД не может быть позже сегодняшней.', field: 'mchdDate' };
    }
    if (!mchdCenter) return { error: 'Укажите удостоверяющий центр.', field: 'mchdCenter' };
    if (mchdCenter.length > 200) return { error: 'Название удостоверяющего центра — до 200 символов.', field: 'mchdCenter' };
    return { mchd: { mchdNumber, mchdDate, mchdCenter } };
  }

  /* ---------- файлы (доверенность PDF) — в IndexedDB: localStorage для них мал ---------- */

  const MAX_PDF_SIZE = 10 * 1024 * 1024;
  let dbPromise = null;

  function openFilesDb() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      if (!window.indexedDB) {
        reject(new Error('Браузер не поддерживает хранение файлов (IndexedDB).'));
        return;
      }
      const request = indexedDB.open('poverka-files', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('files');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error('Не удалось открыть хранилище файлов.'));
    });
    dbPromise.catch(() => { dbPromise = null; });
    return dbPromise;
  }

  function filesTx(mode, action) {
    return openFilesDb().then((db) => new Promise((resolve, reject) => {
      const tx = db.transaction('files', mode);
      const request = action(tx.objectStore('files'));
      tx.oncomplete = () => resolve(request ? request.result : undefined);
      tx.onerror = () => reject(tx.error || new Error('Ошибка хранилища файлов.'));
      tx.onabort = () => reject(tx.error || new Error('Браузер не дал сохранить файл — возможно, не хватает места.'));
    }));
  }

  // Проверка до сохранения: расширение/тип, размер и сигнатура %PDF-
  async function checkPdf(file) {
    if (!file) return { ok: false, error: 'Файл не выбран.' };
    const looksPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name || '');
    if (!looksPdf) return { ok: false, error: 'Нужен файл в формате PDF.' };
    if (!file.size) return { ok: false, error: 'Файл пустой.' };
    if (file.size > MAX_PDF_SIZE) return { ok: false, error: 'Файл больше 10 МБ — приложите версию меньшего размера.' };
    try {
      const head = new Uint8Array(await file.slice(0, 5).arrayBuffer());
      if (String.fromCharCode(...head) !== '%PDF-') return { ok: false, error: 'Файл не похож на PDF — проверьте, что это сам документ, а не ссылка или картинка.' };
      // завершающий маркер: у настоящего PDF %%EOF есть в конце файла
      const tail = new Uint8Array(await file.slice(Math.max(0, file.size - 2048)).arrayBuffer());
      const tailText = new TextDecoder('latin1').decode(tail);
      if (!tailText.includes('%%EOF')) return { ok: false, error: 'Файл не похож на PDF — не найден признак завершения документа.' };
    } catch {
      return { ok: false, error: 'Не удалось прочитать файл.' };
    }
    return { ok: true };
  }

  async function savePowerFile(file) {
    const user = me();
    if (!user) return { ok: false, error: 'Сессия истекла. Войдите заново.' };
    const check = await checkPdf(file);
    if (!check.ok) return check;

    const record = {
      name: String(file.name || 'doverennost.pdf').slice(0, 150),
      size: file.size,
      savedAt: new Date().toISOString(),
      blob: file.slice(0, file.size, 'application/pdf')
    };
    try {
      await filesTx('readwrite', (store) => store.put(record, 'power:' + user.id));
    } catch (err) {
      return { ok: false, error: err.message || 'Не удалось сохранить файл.' };
    }

    const users = read(KEYS.users, []);
    const stored = users.find((u) => u.id === user.id);
    if (stored) {
      stored.powerFile = { name: record.name, size: record.size, savedAt: record.savedAt };
      write(KEYS.users, users);
    }
    return { ok: true, file: { name: record.name, size: record.size } };
  }

  async function powerFile() {
    const user = me();
    if (!user || !user.powerFile) return null;
    try {
      const record = await filesTx('readonly', (store) => store.get('power:' + user.id));
      return record && record.blob ? record : null;
    } catch {
      return null;
    }
  }

  /* ---------- обращения в поддержку: свободный текст + вложения ---------- */

  const MIN_SUPPORT_SUBJECT = 3;
  const MAX_SUPPORT_SUBJECT = 120;
  const MIN_SUPPORT_MESSAGE = 10;
  const MAX_SUPPORT_MESSAGE = 2000;
  const MAX_SUPPORT_FILES = 5;
  const MAX_SUPPORT_FILE_SIZE = 10 * 1024 * 1024;
  const MAX_SUPPORT_TOTAL = 25 * 1024 * 1024;
  // фото, видео MP4/MOV и PDF — то, чем обычно показывают проблему
  const SUPPORT_MEDIA_RE = /^(image\/|video\/mp4|video\/quicktime|application\/pdf)/;

  function checkSupportFile(file) {
    const name = String((file && file.name) || 'файл');
    if (!file || !file.size) return { error: 'Файл «' + name + '» пустой.' };
    if (!SUPPORT_MEDIA_RE.test(String(file.type || ''))) {
      return { error: 'Файл «' + name + '»: приложите фото, видео MP4/MOV или PDF.' };
    }
    if (file.size > MAX_SUPPORT_FILE_SIZE) return { error: 'Файл «' + name + '» больше 10 МБ.' };
    return { ok: true };
  }

  // id обращения — не секрет, поэтому при отсутствии WebCrypto хватает Math.random
  function supportId() {
    const suffix = window.crypto && window.crypto.getRandomValues
      ? randomHex(4)
      : Math.random().toString(16).slice(2, 10);
    return 's' + Date.now().toString(36) + suffix;
  }

  async function addSupportRequest(data) {
    const user = me();
    if (!user) return { ok: false, error: 'Сессия истекла. Войдите заново.' };

    const subject = String(data.subject || '').trim();
    if (subject.length < MIN_SUPPORT_SUBJECT) {
      return { ok: false, error: 'Укажите тему обращения — минимум ' + MIN_SUPPORT_SUBJECT + ' символа.', field: 'subject' };
    }
    if (subject.length > MAX_SUPPORT_SUBJECT) {
      return { ok: false, error: 'Тема — до ' + MAX_SUPPORT_SUBJECT + ' символов.', field: 'subject' };
    }

    const message = String(data.message || '').trim();
    if (message.length < MIN_SUPPORT_MESSAGE) {
      return { ok: false, error: 'Опишите проблему подробнее — минимум ' + MIN_SUPPORT_MESSAGE + ' символов.', field: 'message' };
    }
    if (message.length > MAX_SUPPORT_MESSAGE) {
      return { ok: false, error: 'Опишите проблему короче — до ' + MAX_SUPPORT_MESSAGE + ' символов.', field: 'message' };
    }

    const files = Array.isArray(data.files) ? data.files : [];
    if (files.length > MAX_SUPPORT_FILES) {
      return { ok: false, error: 'Не больше ' + MAX_SUPPORT_FILES + ' вложений в одном обращении.', field: 'files' };
    }
    let total = 0;
    for (let i = 0; i < files.length; i += 1) {
      const check = checkSupportFile(files[i]);
      if (check.error) return { ok: false, error: check.error, field: 'files' };
      total += files[i].size;
    }
    if (total > MAX_SUPPORT_TOTAL) {
      return { ok: false, error: 'Вложения весят больше 25 МБ — приложите файлы поменьше.', field: 'files' };
    }

    const id = supportId();
    const saved = [];
    for (let i = 0; i < files.length; i += 1) {
      const file = files[i];
      const meta = { name: String(file.name || 'файл').slice(0, 150), type: String(file.type || ''), size: file.size };
      try {
        await filesTx('readwrite', (store) => store.put(Object.assign({ blob: file }, meta), 'support:' + id + ':' + i));
      } catch (err) {
        return { ok: false, error: 'Не удалось сохранить вложение: ' + (err.message || 'нет доступа к хранилищу.') };
      }
      saved.push(meta);
    }

    const request = {
      id,
      userId: user.id,
      createdAt: new Date().toISOString(),
      subject,
      message,
      files: saved,
      status: 'new'
    };
    const all = read(KEYS.support, []);
    all.push(request);
    if (!write(KEYS.support, all)) {
      return { ok: false, error: 'Не удалось сохранить обращение: браузер запретил localStorage.' };
    }
    return { ok: true, request };
  }

  function supportRequests() {
    const user = me();
    if (!user) return [];
    return read(KEYS.support, [])
      .filter((request) => request.userId === user.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async function supportFile(requestId, index) {
    const user = me();
    if (!user || !supportRequests().some((request) => request.id === requestId)) return null;
    try {
      return await filesTx('readonly', (store) => store.get('support:' + requestId + ':' + index));
    } catch {
      return null;
    }
  }

  /* ---------- стоимость ---------- */

  function priceFor(areaId, service) {
    const key = service === 'kalibrovka' ? 'kalibrovka' : 'poverka';
    const byArea = (PRICE_LIST.byArea || {})[areaId];
    if (byArea && Number(byArea[key]) > 0) return Number(byArea[key]);
    return Number((PRICE_LIST.default || {})[key]) || 0;
  }

  const demoInns = (limit = 5) =>
    Object.entries(DEMO_COMPANIES)
      .slice(0, limit)
      .map(([inn, c]) => ({ inn, name: c.name }));

  function companyByInn(raw) {
    const inn = digits(raw);
    if (!isValidInn(inn)) {
      return { ok: false, error: 'ИНН не проходит проверку контрольного числа. Проверьте номер.' };
    }
    const company = DEMO_COMPANIES[inn];
    if (!company) {
      return {
        ok: false,
        error: 'В демонстрационной базе нет организации с таким ИНН.',
        demoInns: demoInns(4)
      };
    }
    return {
      ok: true,
      company: {
        inn,
        kind: company.kind,
        name: company.name,
        fullName: company.fullName,
        kpp: company.kpp,
        ogrn: company.ogrn,
        address: company.address,
        director: company.director,
        activity: company.activity
      }
    };
  }

  function approvedType(regNumber) {
    return APPROVED_TYPES[String(regNumber || '').trim()] || null;
  }

  async function register(data) {
    const email = String(data.email || '').trim().toLowerCase();
    const password = String(data.password || '');
    const inn = digits(data.inn);

    if (!cryptoReady()) {
      return { ok: false, error: 'Браузер не поддерживает защищённое хэширование пароля. Обновите браузер.' };
    }
    if (data.consent !== true) {
      return { ok: false, error: 'Нужно согласие на обработку персональных данных.' };
    }
    if (!EMAIL_RE.test(email) || email.length > 120) {
      return { ok: false, error: 'Укажите корректный адрес электронной почты.' };
    }
    if (password.length < 8 || password.length > 72) {
      return { ok: false, error: 'Пароль должен содержать от 8 до 72 символов.' };
    }
    if (!isValidInn(inn) || !DEMO_COMPANIES[inn]) {
      return {
        ok: false,
        error: 'Сначала нажмите «Заполнить»: регистрация доступна для организаций из демо-базы.',
        demoInns: demoInns(4)
      };
    }
    const phone = normalizePhone(data.phone);
    if (!phone) return { ok: false, error: 'Укажите телефон: +7 (999) 123-45-67.' };

    const personName = String(data.personName || '').trim();
    if (personName.length < 3 || personName.length > 120) {
      return { ok: false, error: 'Укажите ФИО представителя (3–120 символов).' };
    }
    const position = String(data.position || '').trim();
    if (position.length < 2 || position.length > 120) {
      return { ok: false, error: 'Укажите должность представителя.' };
    }
    const mchdResult = cleanMchd(data);
    if (mchdResult.error) return { ok: false, error: mchdResult.error, field: mchdResult.field };
    const mchd = mchdResult.mchd;

    const users = read(KEYS.users, []);
    if (users.some((u) => u.email === email)) {
      return { ok: false, error: 'Аккаунт с такой почтой уже зарегистрирован.' };
    }
    if (users.some((u) => u.inn === inn)) {
      return {
        ok: false,
        error: 'Организация с таким ИНН уже зарегистрирована. Войдите в существующий аккаунт.',
        field: 'inn'
      };
    }

    const company = DEMO_COMPANIES[inn];
    const passwordRecord = await createPassword(password);
    const user = {
      id: newId(),
      email,
      password: passwordRecord,
      consentAt: new Date().toISOString(),
      inn,
      name: company.name,
      fullName: company.fullName,
      kpp: company.kpp,
      ogrn: company.ogrn,
      kind: company.kind,
      address: company.address,
      phone,
      personName,
      position,
      mchdNumber: mchd.mchdNumber,
      mchdDate: mchd.mchdDate,
      mchdCenter: mchd.mchdCenter,
      powerFile: null,
      createdAt: new Date().toISOString()
    };
    users.push(user);
    if (!write(KEYS.users, users)) {
      return { ok: false, error: 'Не удалось сохранить данные: браузер запретил localStorage.' };
    }
    write(KEYS.session, user.id);
    return { ok: true, user: publicUser(user) };
  }

  /* ---------- защита входа от перебора (клиентская, до переноса auth на сервер) ---------- */

  const LOGIN_ATTEMPTS_KEY = 'poverka.loginAttempts';
  const LOGIN_MAX_ATTEMPTS = 5;
  const LOGIN_LOCK_MS = 60 * 1000;

  function readLoginAttempts() {
    try {
      return JSON.parse(localStorage.getItem(LOGIN_ATTEMPTS_KEY) || '{}') || {};
    } catch {
      return {};
    }
  }

  function writeLoginAttempts(value) {
    try { localStorage.setItem(LOGIN_ATTEMPTS_KEY, JSON.stringify(value)); } catch { /* необязательное */ }
  }

  function loginLockLeft(email) {
    const rec = readLoginAttempts()[email];
    if (!rec || !rec.until) return 0;
    const left = Number(rec.until) - Date.now();
    return left > 0 ? left : 0;
  }

  function noteLoginFailure(email) {
    const all = readLoginAttempts();
    const rec = all[email] || { count: 0, until: 0 };
    rec.count = Number(rec.count || 0) + 1;
    if (rec.count >= LOGIN_MAX_ATTEMPTS) {
      rec.until = Date.now() + LOGIN_LOCK_MS;
      rec.count = 0;
    }
    all[email] = rec;
    const now = Date.now();
    Object.keys(all).forEach((key) => {
      if (all[key].until && all[key].until < now - 24 * 60 * 60 * 1000) delete all[key];
    });
    writeLoginAttempts(all);
  }

  function clearLoginFailures(email) {
    const all = readLoginAttempts();
    if (all[email]) {
      delete all[email];
      writeLoginAttempts(all);
    }
  }

  async function login(email, password) {
    const emailKey = String(email || '').trim().toLowerCase();
    const locked = loginLockLeft(emailKey);
    if (locked > 0) {
      return { ok: false, error: 'Слишком много попыток входа. Повторите через ' + Math.ceil(locked / 1000) + ' с.' };
    }

    const users = read(KEYS.users, []);
    const user = users.find((u) => u.email === emailKey);
    const rawPassword = String(password || '');
    if (!user || !(await verifyPassword(user, rawPassword))) {
      noteLoginFailure(emailKey);
      return { ok: false, error: 'Неверная почта или пароль.' };
    }
    clearLoginFailures(emailKey);

    // аккаунты со старым FNV-хэшем или меньшим числом итераций переводим на актуальный PBKDF2
    if (cryptoReady() && (!user.password || user.password.iterations < PBKDF2_ITERATIONS)) {
      user.password = await createPassword(rawPassword);
      delete user.hash;
      write(KEYS.users, users);
    }
    write(KEYS.session, user.id);
    return { ok: true, user: publicUser(user) };
  }

  function logout() {
    localStorage.removeItem(KEYS.session);
  }

  function me() {
    const id = read(KEYS.session, null);
    if (!id) return null;
    const user = read(KEYS.users, []).find((u) => u.id === id);
    return user ? publicUser(user) : null;
  }

  function itemView(item, order) {
    const area = VERIFICATION_AREAS.find((a) => a.id === item.areaId);
    // заявки до версии 15: один заводской номер и количество, без услуги и цены
    const serials = Array.isArray(item.serials) && item.serials.length
      ? item.serials
      : [item.serial].filter(Boolean);
    const service = item.service || (order && order.workType) || 'poverka';
    const unitPrice = Number(item.unitPrice) >= 0 && item.unitPrice != null
      ? Number(item.unitPrice)
      : priceFor(item.areaId, service);
    return Object.assign({}, item, {
      areaTitle: area ? area.title : '',
      serials,
      service,
      unitPrice,
      total: serials.length * unitPrice
    });
  }

  function orderView(order) {
    const legacyItem = order.items
      ? null
      : {
          name: order.instrument || '',
          type: order.typeName || '',
          serial: order.serial || '',
          qty: order.qty || 1,
          year: order.year || '',
          regNumber: order.regNumber || '',
          manufacturer: order.manufacturer || '',
          mpi: order.mpi || '',
          areaId: order.areaId || '',
          methodId: order.methodId || ''
        };
    const items = (order.items || [legacyItem]).filter(Boolean).map((item) => itemView(item, order));
    return Object.assign({}, order, {
      items,
      itemsCount: items.length,
      siCount: items.reduce((sum, item) => sum + item.serials.length, 0),
      total: items.reduce((sum, item) => sum + item.total, 0),
      methodTitle: order.methodTitle || ''
    });
  }

  function orders() {
    const user = me();
    if (!user) return [];
    return read(KEYS.orders, [])
      .filter((o) => o.userId === user.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map(orderView);
  }

  function cleanItem(raw) {
    const name = String(raw.name || '').trim();
    if (name.length < 2 || name.length > 200) {
      return { error: 'Укажите наименование СИ (2–200 символов).' };
    }
    const serials = (Array.isArray(raw.serials) ? raw.serials : [])
      .map((value) => String(value || '').trim())
      .filter(Boolean);
    if (!serials.length) {
      return { error: 'Укажите хотя бы один заводской номер СИ.' };
    }
    if (serials.length > MAX_SERIALS) {
      return { error: 'На одну позицию — не больше ' + MAX_SERIALS + ' заводских номеров.' };
    }
    if (serials.some((serial) => serial.length > 60)) {
      return { error: 'Заводской номер — не длиннее 60 символов.' };
    }
    const seen = new Set();
    const duplicate = serials.find((serial) => {
      const key = serial.toLowerCase();
      if (seen.has(key)) return true;
      seen.add(key);
      return false;
    });
    if (duplicate) {
      return { error: 'Заводской номер ' + duplicate + ' указан дважды.' };
    }

    const service = raw.service === 'kalibrovka' ? 'kalibrovka' : 'poverka';
    const qtySets = Number(raw.qtySets || 0);
    if (!Number.isInteger(qtySets) || qtySets < 0 || qtySets > 500) {
      return { error: 'Количество наборов — целое число от 0 до 500.' };
    }

    const year = String(raw.year || '').trim();
    if (year && !/^(19[5-9]\d|20\d{2})$/.test(year)) {
      return { error: 'Дата выпуска указывается четырьмя цифрами.' };
    }

    const regNumber = String(raw.regNumber || '').trim();
    if (regNumber && !/^\d{5}-\d{2}$/.test(regNumber)) {
      return { error: 'Номер гос. реестра указывается в формате 12345-06.' };
    }

    let areaId = String(raw.areaId || '');
    if (areaId && !VERIFICATION_AREAS.some((a) => a.id === areaId)) areaId = '';

    const trim = (value, max) => String(value || '').trim().slice(0, max);

    // транспортные данные — свои у каждой позиции: две позиции могут ехать по-разному
    const transferMethod = ['pickup', 'transport', 'onsite'].includes(raw.transferMethod) ? raw.transferMethod : 'pickup';
    const rawTransport = raw.transport || {};
    const transport = {
      company: trim(rawTransport.company, 200),
      deliveryDate: String(rawTransport.deliveryDate || '').trim(),
      pickupDate: String(rawTransport.pickupDate || '').trim(),
      edoId: trim(rawTransport.edoId, 100)
    };
    if (transferMethod === 'transport' && !transport.company) {
      return { error: 'Укажите транспортную компанию для позиции «На территория ВНИИМ».' };
    }
    if (transport.deliveryDate && !isIsoDate(transport.deliveryDate)) {
      return { error: 'Проверьте дату доставки СИ на Предприятие.' };
    }
    if (transport.pickupDate && !isIsoDate(transport.pickupDate)) {
      return { error: 'Проверьте дату вывоза СИ с Предприятия.' };
    }
    if (transport.deliveryDate && transport.pickupDate && transport.pickupDate < transport.deliveryDate) {
      return { error: 'Дата вывоза СИ не может быть раньше даты доставки.' };
    }
    const hasTransport = Boolean(transport.company || transport.deliveryDate || transport.pickupDate || transport.edoId);

    return {
      item: {
        name,
        type: trim(raw.type, 120),
        modification: trim(raw.modification, 120),
        qtySets,
        qty: serials.length,
        serials,
        service,
        unitPrice: priceFor(areaId, service),
        year,
        regNumber,
        areaId,
        accuracyClass: trim(raw.accuracyClass, 60),
        range: trim(raw.range, 200),
        completeness: trim(raw.completeness, 200),
        verificationType: ['primary', 'periodic'].includes(raw.verificationType) ? raw.verificationType : 'periodic',
        etalon: Boolean(raw.etalon),
        attested: Boolean(raw.attested),
        transferMethod,
        transport: hasTransport ? transport : null,
        urgency: ['normal', '1', '2', '4', '10'].includes(String(raw.urgency)) ? String(raw.urgency) : 'normal',
        manufacturer: trim(raw.manufacturer, 200),
        mpi: trim(raw.mpi, 40)
      }
    };
  }

  function createOrder(data) {
    const user = me();
    if (!user) return { ok: false, error: 'Сессия истекла. Войдите заново.' };

    const rawItems = Array.isArray(data.items) ? data.items : [];
    if (!rawItems.length) return { ok: false, error: 'Добавьте хотя бы одно средство измерений.' };

    const items = [];
    for (let i = 0; i < rawItems.length; i += 1) {
      const cleaned = cleanItem(rawItems[i]);
      if (cleaned.error) return { ok: false, error: 'Строка ' + (i + 1) + ': ' + cleaned.error };
      items.push(cleaned.item);
    }

    const contactName = String(data.contactName || '').trim().slice(0, 120);
    if (contactName.length < 2) return { ok: false, error: 'Укажите контактное лицо.' };

    const contactEmail = String(data.contactEmail || '').trim().toLowerCase();
    if (!EMAIL_RE.test(contactEmail)) return { ok: false, error: 'Укажите корректный e-mail для уведомлений.' };

    const contactPhone = normalizePhone(data.contactPhone);
    if (!contactPhone) return { ok: false, error: 'Укажите контактный телефон: +7 (999) 123-45-67.' };

    const workType = data.workType === 'kalibrovka' ? 'kalibrovka' : 'poverka';
    const requestType = ['once', 'contract', 'offer'].includes(data.requestType) ? data.requestType : 'once';

    // снимок реквизитов заказчика — приложение к договору не изменится, если профиль поправят позже
    const customer = {
      name: user.name,
      fullName: user.fullName || user.name,
      kind: user.kind,
      inn: user.inn,
      kpp: user.kpp || '',
      ogrn: user.ogrn || '',
      address: user.address || '',
      personName: user.personName,
      position: user.position,
      mchdNumber: user.mchdNumber,
      mchdDate: user.mchdDate,
      mchdCenter: user.mchdCenter
    };

    const all = read(KEYS.orders, []);
    const now = new Date();
    const yearPrefix = `ЗВ-${now.getFullYear()}-`;
    const number = yearPrefix + String(all.filter((o) => o.number.startsWith(yearPrefix)).length + 1).padStart(4, '0');

    const order = {
      id: 'o' + Date.now().toString(36),
      userId: user.id,
      number,
      createdAt: now.toISOString(),
      workType,
      requestType,
      contactName,
      contactEmail,
      contactPhone,
      comment: String(data.comment || '').trim().slice(0, 1000),
      items,
      customer,
      status: 'new'
    };
    all.push(order);
    if (!write(KEYS.orders, all)) {
      return { ok: false, error: 'Не удалось сохранить заявку: браузер запретил localStorage.' };
    }

    return { ok: true, order: orderView(order) };
  }

  return {
    isValidInn,
    demoCompanies: demoInns,
    companyByInn,
    approvedType,
    services: () => ({ areas: VERIFICATION_AREAS, methods: VERIFICATION_METHODS }),
    priceFor,
    maxSerials: MAX_SERIALS,
    checkPdf,
    savePowerFile,
    powerFile,
    checkSupportFile,
    addSupportRequest,
    supportRequests,
    supportFile,
    maxSupportFiles: MAX_SUPPORT_FILES,
    maxSupportMessage: MAX_SUPPORT_MESSAGE,
    register,
    login,
    logout,
    me,
    orders,
    createOrder
  };
})();
