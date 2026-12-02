'use strict';

// Проверка клиентской валидации заявки: лимит заводских номеров и дубли.
// store.js — браузерный модуль, поэтому грузим его в изолированный vm-контекст
// с минимальными заглушками localStorage и справочников.

const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const SOURCE = fs.readFileSync(path.join(ROOT, 'assets', 'store.js'), 'utf8');

function makeStorage() {
  const map = new Map();
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => { map.set(String(key), String(value)); },
    removeItem: (key) => { map.delete(String(key)); }
  };
}

function createStore() {
  const storage = makeStorage();
  const user = {
    id: 'u1', email: 'test@example.ru', inn: '7809022120', name: 'Тест', fullName: 'Тест',
    kpp: '783901001', ogrn: '1027810219007', kind: 'legal', address: 'Санкт-Петербург',
    phone: '+79991234567', personName: 'Иван Иванов', position: 'Директор',
    mchdNumber: '', mchdDate: '', mchdCenter: '', powerFile: null
  };
  storage.setItem('poverka.users', JSON.stringify([user]));
  storage.setItem('poverka.session', JSON.stringify(user.id));

  const ctx = {
    window: {},
    localStorage: storage,
    PRICE_LIST: { default: { poverka: 1000, kalibrovka: 1000 }, byArea: {} },
    VERIFICATION_AREAS: [],
    VERIFICATION_METHODS: [],
    DEMO_COMPANIES: {},
    APPROVED_TYPES: {}
  };
  vm.createContext(ctx);
  vm.runInContext(SOURCE, ctx);
  return ctx.window.Store;
}

function orderData(serials) {
  return {
    workType: 'poverka',
    requestType: 'once',
    contactName: 'Иван',
    contactEmail: 'test@example.ru',
    contactPhone: '+7 (999) 123-45-67',
    comment: '',
    items: [{ name: 'Манометр', serials }]
  };
}

const serials = (count) => Array.from({ length: count }, (_, i) => 'SN-' + String(i + 1).padStart(3, '0'));

const Store = createStore();

test('лимит заводских номеров — 30', () => {
  assert.equal(Store.maxSerials, 30);
});

test('30 заводских номеров принимаются', () => {
  const result = Store.createOrder(orderData(serials(30)));
  assert.equal(result.ok, true);
  assert.equal(result.order.items[0].serials.length, 30);
});

test('31-й заводской номер отклоняется', () => {
  const result = Store.createOrder(orderData(serials(31)));
  assert.equal(result.ok, false);
  assert.match(result.error, /не больше 30/);
});

test('повторяющийся заводской номер отклоняется', () => {
  const list = serials(5);
  list[4] = list[0];
  const result = Store.createOrder(orderData(list));
  assert.equal(result.ok, false);
  assert.match(result.error, /дважды/);
});

test('слишком длинный заводской номер отклоняется', () => {
  const result = Store.createOrder(orderData(['X'.repeat(61)]));
  assert.equal(result.ok, false);
  assert.match(result.error, /60/);
});

test('транспортные данные сохраняются отдельно для каждой позиции', () => {
  const result = Store.createOrder(Object.assign(orderData(['A1']), {
    items: [
      {
        name: 'Манометр', serials: ['A1'], transferMethod: 'transport',
        transport: { company: 'Деловые Линии', deliveryDate: '2026-12-10', pickupDate: '2026-12-15', edoId: 'EDO-1' }
      },
      {
        name: 'Весы', serials: ['B1'], transferMethod: 'transport',
        transport: { company: 'Почта России' }
      }
    ]
  }));
  assert.equal(result.ok, true);
  assert.equal(result.order.items[0].transport.company, 'Деловые Линии');
  assert.equal(result.order.items[0].transport.edoId, 'EDO-1');
  assert.equal(result.order.items[1].transport.company, 'Почта России');
});

test('позиция «На территория ВНИИМ» без транспортной компании отклоняется', () => {
  const result = Store.createOrder(Object.assign(orderData(['A1']), {
    items: [{ name: 'Манометр', serials: ['A1'], transferMethod: 'transport' }]
  }));
  assert.equal(result.ok, false);
  assert.match(result.error, /транспортную компанию/);
});

test('вывоз раньше доставки отклоняется', () => {
  const result = Store.createOrder(Object.assign(orderData(['A1']), {
    items: [{
      name: 'Манометр', serials: ['A1'], transferMethod: 'transport',
      transport: { company: 'Деловые Линии', deliveryDate: '2026-12-15', pickupDate: '2026-12-10' }
    }]
  }));
  assert.equal(result.ok, false);
  assert.match(result.error, /раньше даты доставки/);
});

const file = (name, type, size) => ({ name, type, size });
const support = (extra) => Object.assign({ subject: 'Не подтянулся тип СИ' }, extra);

test('обращение в поддержку сохраняется и попадает в список', async () => {
  const result = await Store.addSupportRequest(support({
    message: 'Не подтянулся тип СИ по номеру гос. реестра.'
  }));
  assert.equal(result.ok, true);
  const list = Store.supportRequests();
  assert.equal(list.length, 1);
  assert.equal(list[0].subject, 'Не подтянулся тип СИ');
  assert.equal(list[0].message, 'Не подтянулся тип СИ по номеру гос. реестра.');
  assert.equal(list[0].status, 'new');
  assert.deepEqual(list[0].files, []);
});

test('без темы обращение не принимается', async () => {
  const result = await Store.addSupportRequest({ message: 'Тему забыл указать, но проблема есть.' });
  assert.equal(result.ok, false);
  assert.match(result.error, /тему/i);
});

test('слишком длинная тема отклоняется', async () => {
  const result = await Store.addSupportRequest(support({
    subject: 'т'.repeat(121),
    message: 'Проблема с заявкой, описание достаточно длинное.'
  }));
  assert.equal(result.ok, false);
  assert.match(result.error, /Тема/);
});

test('слишком короткое обращение отклоняется', async () => {
  const result = await Store.addSupportRequest(support({ message: 'ой' }));
  assert.equal(result.ok, false);
  assert.match(result.error, /подробнее/);
});

test('слишком длинное обращение отклоняется', async () => {
  const result = await Store.addSupportRequest(support({ message: 'х'.repeat(Store.maxSupportMessage + 1) }));
  assert.equal(result.ok, false);
  assert.match(result.error, /короче/);
});

test('больше пяти вложений отклоняется', async () => {
  const files = Array.from({ length: 6 }, (_, i) => file('p' + i + '.png', 'image/png', 1024));
  const result = await Store.addSupportRequest(support({ message: 'Прикладываю шесть скриншотов проблемы.', files }));
  assert.equal(result.ok, false);
  assert.match(result.error, /пять|5 вложений/);
});

test('exe и прочие типы вложений не принимаются', async () => {
  const result = await Store.addSupportRequest(support({
    message: 'Вот файл с проблемой, посмотрите.',
    files: [file('virus.exe', 'application/x-msdownload', 1024)]
  }));
  assert.equal(result.ok, false);
  assert.match(result.error, /фото|PDF/);
});

test('пустое вложение отклоняется', async () => {
  const result = await Store.addSupportRequest(support({
    message: 'Прикладываю пустой файл по ошибке.',
    files: [file('empty.png', 'image/png', 0)]
  }));
  assert.equal(result.ok, false);
  assert.match(result.error, /пустой/);
});

test('вложение сохраняется в IndexedDB, без неё — понятная ошибка', async () => {
  // в тестовом окружении IndexedDB нет: проверяем, что не падаем и объясняем причину
  const result = await Store.addSupportRequest(support({
    message: 'Скриншот ошибки во вложении.',
    files: [file('screen.png', 'image/png', 2048)]
  }));
  assert.equal(result.ok, false);
  assert.match(result.error, /вложение/i);
  assert.equal(Store.supportRequests().length, 1);
});
