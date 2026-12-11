// Code.gs 單元測試：用假的 SpreadsheetApp 跑真正的 Code.gs（A5、A6、A8、A9、A10）
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { createGas, loadCodeGs, sha256Bytes } = require('../mock/fake-gas.js');

const SRC = fs.readFileSync(path.join(__dirname, '..', 'apps-script', 'Code.gs'), 'utf8');
const TOKEN_A = 'tokenAAAAAAAAAAAAAAAAAAAA';
const TOKEN_B = 'tokenBBBBBBBBBBBBBBBBBBBB';

function boot(opts = {}) {
  let t = 1_000_000;
  const gas = createGas({ props: { ADMIN_CODE: 'secret-admin', STATS_CODE: 'Demo' }, now: () => t });
  const code = loadCodeGs(SRC, gas);
  code.setup();
  if (!opts.noRound) code.handle_({ action: 'openRound', adminCode: 'secret-admin' });
  const post = body => JSON.parse(code.doPost({ postData: { contents: JSON.stringify(body) } }).getContent());
  return { gas, code, post, tick: s => { t += s * 1000; } };
}
const good = (p = {}) => Object.assign({ itemId: 'D030', size: '大杯', sugar: '微糖', ice: '少冰', toppings: [], qty: 1, drinker: '小明', orderedBy: '小明' }, p);
const orderRows = gas => gas.__book.getSheetByName('訂單').rows.slice(1);

test('SHA-256 實作與 Node crypto 一致', () => {
  for (const s of ['', 'abc', '小明', 'x'.repeat(200)]) {
    const hex = sha256Bytes(s).map(b => ((b + 256) % 256).toString(16).padStart(2, '0')).join('');
    assert.equal(hex, crypto.createHash('sha256').update(s, 'utf8').digest('hex'));
  }
});

test('setup 建好四個工作表並放入 50嵐 菜單', () => {
  const { gas, post } = boot();
  for (const n of ['菜單', '設定', '輪次', '訂單']) assert.ok(gas.__book.getSheetByName(n));
  const r = post({ action: 'load' });
  assert.equal(r.ok, true);
  assert.equal(r.settings.storeName, '50嵐 嘉義朴子店');
  assert.ok(r.menu.length >= 60);
  assert.equal(r.round.status, '開放');
});

test('doGet 健康檢查', () => {
  const { code } = boot();
  assert.deepEqual(JSON.parse(code.doGet().getContent()), { ok: true, service: 'drink-order' });
});

test('add 成功，單價由後端算（含加料）', () => {
  const { post } = boot();
  const r = post({ action: 'add', token: TOKEN_A, order: good({ toppings: ['珍珠'], unitPrice: 1 }) });
  assert.equal(r.ok, true);
  assert.equal(r.unitPrice, 65);
  const l = post({ action: 'load', token: TOKEN_A });
  assert.equal(l.orders.length, 1);
  assert.equal(l.orders[0].unitPrice, 65);
  assert.equal('hash' in l.orders[0], false, 'load 不能回傳修改碼雜湊');
});

test('A9 拒絕不在菜單裡的品項、糖度、冰塊、加料、尺寸', () => {
  const { post } = boot();
  const cases = [
    [{ itemId: 'NOPE' }, '菜單上沒有這個品項'],
    [{ sugar: '超甜' }, '還沒選糖度'],
    [{ ice: '雪山' }, '還沒選冰塊'],
    [{ size: '特大杯' }, '還沒選尺寸'],
    [{ toppings: ['金箔'] }, '沒有這個加料：金箔'],
    [{ itemId: 'D018', ice: '熱' }, '還沒選冰塊'],          // 多多綠只能冷飲
    [{ itemId: 'D058', toppings: ['珍珠'] }, '這個品項不能加料'], // 冰淇淋不能加料
    [{ qty: 0 }, '杯數要 1 到 20'],
    [{ qty: 21 }, '杯數要 1 到 20'],
    [{ qty: 1.5 }, '杯數要 1 到 20'],
    [{ drinker: '  ' }, '還沒填喝的人'],
    [{ orderedBy: '' }, '還沒填你的名字'],
    [{ drinker: '一二三四五六七八九十一二三四五六七八九十一' }, '名字最多 20 個字'],
    [{ note: 'x'.repeat(51) }, '備註最多 50 個字']
  ];
  for (const [patch, msg] of cases) {
    const r = post({ action: 'add', token: TOKEN_A + cases.indexOf(cases.find(c => c[0] === patch)), order: good(patch) });
    assert.equal(r.ok, false, JSON.stringify(patch));
    assert.equal(r.error, msg, JSON.stringify(patch));
  }
});

test('A9 前端送來的假價錢不採用', () => {
  const { post, gas } = boot();
  post({ action: 'add', token: TOKEN_A, order: good({ unitPrice: 1, price: 1 }) });
  assert.equal(orderRows(gas)[0][13], 55);
});

test('A8 開頭是 = + - @ 的文字寫入前加單引號，讀回是文字', () => {
  const { post, gas } = boot();
  const r = post({ action: 'add', token: TOKEN_A, order: good({ drinker: '=1+1', orderedBy: '@me', note: '-少冰' }) });
  assert.equal(r.ok, true);
  const raw = orderRows(gas)[0];
  assert.equal(raw[4], "'=1+1");
  assert.equal(raw[5], "'@me");
  assert.equal(raw[14], "'-少冰");
  const l = post({ action: 'load', token: TOKEN_A });
  assert.equal(l.orders[0].drinker, '=1+1');
});

test('A8 名字裡的 HTML 原樣存成文字', () => {
  const { post } = boot();
  post({ action: 'add', token: TOKEN_A, order: good({ drinker: '<svg onload=alert()>' }) });
  assert.equal(post({ action: 'load', token: TOKEN_A }).orders[0].drinker, '<svg onload=alert()>');
});

test('A5 只能改、刪自己的單；管理碼可以改任何人的', () => {
  const { post, tick } = boot();
  const id = post({ action: 'add', token: TOKEN_A, order: good() }).orderId;
  let r = post({ action: 'edit', orderId: id, token: TOKEN_B, order: good({ sugar: '無糖' }) });
  assert.equal(r.ok, false); assert.equal(r.error, '只能改自己送出的單');
  r = post({ action: 'remove', orderId: id, token: TOKEN_B });
  assert.equal(r.ok, false);
  r = post({ action: 'remove', orderId: id });
  assert.equal(r.ok, false);
  r = post({ action: 'edit', orderId: id, token: TOKEN_A, order: good({ sugar: '無糖' }) });
  assert.equal(r.ok, true);
  assert.equal(post({ action: 'load', token: TOKEN_A }).orders[0].sugar, '無糖');
  r = post({ action: 'edit', orderId: id, adminCode: 'secret-admin', order: good({ sugar: '半糖' }) });
  assert.equal(r.ok, true);
  tick(5);
  r = post({ action: 'remove', orderId: id, token: TOKEN_A });
  assert.equal(r.ok, true);
  assert.equal(post({ action: 'load', token: TOKEN_A }).orders.length, 0);
  r = post({ action: 'remove', orderId: id, token: TOKEN_A });
  assert.equal(r.error, '這筆單已經刪掉了');
});

test('刪單只改狀態，不刪列', () => {
  const { post, gas } = boot();
  const id = post({ action: 'add', token: TOKEN_A, order: good() }).orderId;
  post({ action: 'remove', orderId: id, token: TOKEN_A });
  const rows = orderRows(gas);
  assert.equal(rows.length, 1);
  assert.equal(rows[0][16], '已刪除');
});

test('A6 截止後拒絕 add、edit、remove（管理碼例外）', () => {
  const { post, tick } = boot();
  const id = post({ action: 'add', token: TOKEN_A, order: good() }).orderId;
  assert.equal(post({ action: 'closeRound', adminCode: 'secret-admin' }).ok, true);
  tick(5);
  assert.equal(post({ action: 'load' }).round.status, '已截止');
  assert.equal(post({ action: 'add', token: TOKEN_B, order: good() }).error, '這一輪已截止');
  assert.equal(post({ action: 'edit', orderId: id, token: TOKEN_A, order: good() }).error, '這一輪已截止');
  assert.equal(post({ action: 'remove', orderId: id, token: TOKEN_A }).error, '這一輪已截止');
  assert.equal(post({ action: 'remove', orderId: id, adminCode: 'secret-admin' }).ok, true);
});

test('A6 截止時間過了自動截止', () => {
  const { post } = boot({ noRound: true });
  const past = new Date(Date.now() - 60_000).toISOString();
  assert.equal(post({ action: 'openRound', adminCode: 'secret-admin', deadline: past }).ok, true);
  const l = post({ action: 'load' });
  assert.equal(l.round.status, '已截止');
  assert.equal(post({ action: 'add', token: TOKEN_A, order: good() }).error, '這一輪已截止');
});

test('還沒開單時不能點', () => {
  const { post } = boot({ noRound: true });
  assert.equal(post({ action: 'load' }).round, null);
  assert.equal(post({ action: 'add', token: TOKEN_A, order: good() }).error, '還沒開單');
});

test('開新一輪：舊單不算進新一輪', () => {
  const { post } = boot();
  post({ action: 'add', token: TOKEN_A, order: good() });
  post({ action: 'openRound', adminCode: 'secret-admin' });
  const l = post({ action: 'load', token: TOKEN_A });
  assert.equal(l.orders.length, 0);
  assert.equal(l.round.status, '開放');
});

test('管理動作要正確管理碼', () => {
  const { post } = boot();
  // 開單、截止也接受統計密碼，所以管理碼錯時回「密碼不對」
  assert.equal(post({ action: 'openRound', adminCode: 'wrong' }).error, '密碼不對');
  assert.equal(post({ action: 'closeRound' }).error, '密碼不對');
  assert.equal(post({ action: 'remove', orderId: 'x', adminCode: 'wrong' }).error, '找不到這筆單');
  assert.equal(post({ action: 'checkAdmin', adminCode: 'secret-admin' }).ok, true);
});

test('沒設管理碼時拒絕管理動作', () => {
  const gas = createGas({ props: {} });
  const code = loadCodeGs(SRC, gas);
  code.setup();
  const r = JSON.parse(code.doPost({ postData: { contents: JSON.stringify({ action: 'openRound', adminCode: 'x' }) } }).getContent());
  assert.match(r.error, /還沒設定統計密碼/);
  const c = JSON.parse(code.doPost({ postData: { contents: JSON.stringify({ action: 'checkAdmin', adminCode: 'x' }) } }).getContent());
  assert.match(c.error, /還沒設定管理碼/);
});

test('限速：同一修改碼 3 秒內只能送一次', () => {
  const { post, tick } = boot();
  assert.equal(post({ action: 'add', token: TOKEN_A, order: good() }).ok, true);
  assert.equal(post({ action: 'add', token: TOKEN_A, order: good() }).error, '送太快了，等幾秒再按一次');
  assert.equal(post({ action: 'add', token: TOKEN_B, order: good() }).ok, true);
  tick(3.1);
  assert.equal(post({ action: 'add', token: TOKEN_A, order: good() }).ok, true);
});

test('A10 兩人同時送出：寫入都在鎖內，兩筆都在、各自一列', () => {
  const { post, gas } = boot();
  const before = gas.__lock.acquired;
  const a = post({ action: 'add', token: TOKEN_A, order: good({ drinker: '小明' }) });
  const b = post({ action: 'add', token: TOKEN_B, order: good({ drinker: '小華' }) });
  assert.ok(a.ok && b.ok);
  assert.notEqual(a.orderId, b.orderId);
  assert.equal(gas.__lock.acquired - before, 2);
  assert.equal(gas.__lock.released, gas.__lock.acquired);
  assert.equal(gas.__lock.held, false);
  assert.deepEqual(orderRows(gas).map(r => r[4]), ['小明', '小華']);
});

test('A10 拿不到鎖時回白話錯誤，不寫入', () => {
  const { post, gas } = boot();
  gas.__lock.held = true; // 模擬另一個人正在寫
  const r = post({ action: 'add', token: TOKEN_A, order: good() });
  assert.equal(r.ok, false);
  assert.equal(r.error, '現在很多人同時送出，再按一次');
  assert.equal(orderRows(gas).length, 0);
});

test('壞掉的請求回白話錯誤', () => {
  const { code, post } = boot();
  const bad = JSON.parse(code.doPost({ postData: { contents: 'not json' } }).getContent());
  assert.equal(bad.ok, false);
  assert.equal(post({ action: 'hack' }).error, '不認得的動作');
  assert.equal(post({ action: 'add', token: 'short', order: good() }).error, '缺少修改碼，請重新整理頁面');
});

test('load 只回傳自己這台裝置的單，看不到別人的', () => {
  const { post } = boot();
  post({ action: 'add', token: TOKEN_A, order: good({ drinker: '小明' }) });
  post({ action: 'add', token: TOKEN_B, order: good({ drinker: '小華' }) });
  assert.deepEqual(post({ action: 'load', token: TOKEN_A }).orders.map(o => o.drinker), ['小明']);
  assert.deepEqual(post({ action: 'load' }).orders, []);
});

test('每筆訂單寫入台北日期', () => {
  const { post, gas } = boot();
  post({ action: 'add', token: TOKEN_A, order: good() });
  const raw = orderRows(gas)[0];
  assert.match(raw[1], /^\d{4}-\d{2}-\d{2}$/);
  const tw = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
  assert.equal(raw[1], tw);
});

test('統計要密碼，不分大小寫', () => {
  const { post } = boot();
  assert.equal(post({ action: 'stats' }).error, '密碼不對');
  assert.equal(post({ action: 'stats', pass: 'dem' }).error, '密碼不對');
  for (const p of ['Demo', 'demo', 'DEMO', ' dEmO ']) assert.equal(post({ action: 'stats', pass: p }).ok, true, p);
});

test('沒設統計密碼時拒絕', () => {
  const gas = createGas({ props: { ADMIN_CODE: 'x' } });
  const code = loadCodeGs(SRC, gas);
  code.setup();
  const r = JSON.parse(code.doPost({ postData: { contents: JSON.stringify({ action: 'stats', pass: 'Demo' }) } }).getContent());
  assert.match(r.error, /還沒設定統計密碼/);
});

test('統計依輪次：預設看目前這一輪（跨天也算同一輪），可以選以前的輪次', () => {
  const { post, gas } = boot();
  post({ action: 'add', token: TOKEN_A, order: good({ drinker: '小明', qty: 2 }) });
  // 同一輪、隔天點的單（日期不同）照樣算在這一輪
  post({ action: 'add', token: TOKEN_B, order: good({ drinker: '小華' }) });
  gas.__book.getSheetByName('訂單').rows[2][1] = '2026-12-31';
  const firstRound = post({ action: 'stats', pass: 'demo' }).roundId;
  post({ action: 'openRound', adminCode: 'secret-admin' });
  post({ action: 'add', token: 'tokenCCCCCCCCCCCCCCCCCCCC', order: good({ drinker: '小美' }) });

  const now = post({ action: 'stats', pass: 'demo' });
  assert.equal(now.ok, true);
  assert.equal(now.rounds.length, 2);
  assert.equal(now.rounds[0].current, true);
  assert.equal(now.rounds[0].status, '開放');
  assert.equal(now.rounds[0].qty, 1);
  assert.equal(now.rounds[1].id, firstRound);
  assert.equal(now.rounds[1].status, '已截止');
  assert.equal(now.rounds[1].qty, 3);
  assert.equal(now.roundId, now.rounds[0].id);
  assert.deepEqual(now.orders.map(o => o.drinker), ['小美']);
  assert.equal('hash' in now.orders[0], false);

  const old = post({ action: 'stats', pass: 'demo', roundId: firstRound });
  assert.equal(old.roundId, firstRound);
  assert.deepEqual(old.orders.map(o => o.drinker).sort(), ['小明', '小華']);

  const bad = post({ action: 'stats', pass: 'demo', roundId: 'nope' });
  assert.equal(bad.roundId, now.rounds[0].id);
});

test('統計不含已刪除的單', () => {
  const { post } = boot();
  const id = post({ action: 'add', token: TOKEN_A, order: good() }).orderId;
  post({ action: 'add', token: TOKEN_B, order: good({ drinker: '小華' }) });
  post({ action: 'remove', orderId: id, token: TOKEN_A });
  assert.deepEqual(post({ action: 'stats', pass: 'demo' }).orders.map(o => o.drinker), ['小華']);
});

test('熱銷前三名：這一輪、有效單、依品項加總杯數，同杯數照菜單順序，不含名字', () => {
  const { post, tick } = boot();
  const T = n => 'token' + String(n).repeat(16);
  post({ action: 'add', token: T(1), order: good({ itemId: 'D030', qty: 2 }) });               // 波霸奶茶 2
  post({ action: 'add', token: T(2), order: good({ itemId: 'D030', sugar: '無糖', qty: 1 }) }); // 波霸奶茶 +1（糖度不同也算同品項）
  post({ action: 'add', token: T(3), order: good({ itemId: 'D037', qty: 1 }) });               // 紅茶拿鐵 1
  post({ action: 'add', token: T(4), order: good({ itemId: 'D003', size: '中杯', qty: 1 }) }); // 四季春青茶 1（菜單較前面）
  post({ action: 'add', token: T(5), order: good({ itemId: 'D001', size: '中杯', qty: 1 }) }); // 茉莉綠茶 1
  const del = post({ action: 'add', token: T(6), order: good({ itemId: 'D050', qty: 9 }) }).orderId; // 之後刪掉
  post({ action: 'remove', orderId: del, token: T(6) });
  const hot = post({ action: 'load' }).hot;
  assert.deepEqual(hot, [
    { itemId: 'D030', qty: 3, rank: 1 },
    { itemId: 'D001', qty: 1, rank: 2 },
    { itemId: 'D003', qty: 1, rank: 3 }
  ]);
  assert.equal(JSON.stringify(hot).includes('小明'), false);
  // 開新一輪就重算
  post({ action: 'openRound', adminCode: 'secret-admin' });
  assert.deepEqual(post({ action: 'load' }).hot, []);
});

test('開單、截止：統計密碼（不分大小寫）也可以，錯的密碼不行', () => {
  const { post } = boot({ noRound: true });
  assert.equal(post({ action: 'openRound', pass: 'nope' }).error, '密碼不對');
  assert.equal(post({ action: 'openRound' }).error, '密碼不對');
  assert.equal(post({ action: 'openRound', pass: 'DEMO' }).ok, true);
  assert.equal(post({ action: 'load' }).round.status, '開放');
  assert.equal(post({ action: 'closeRound', pass: 'nope' }).error, '密碼不對');
  assert.equal(post({ action: 'closeRound', pass: 'demo' }).ok, true);
  assert.equal(post({ action: 'load' }).round.status, '已截止');
  // 統計密碼不能刪別人的單、不能過管理檢查
  assert.equal(post({ action: 'checkAdmin', adminCode: 'demo' }).error, '管理碼不對');
});
