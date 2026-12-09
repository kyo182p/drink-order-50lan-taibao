// 合計函式單元測試（A2、A3、A15）  執行：node --test tests/
const test = require('node:test');
const assert = require('node:assert/strict');
const { summarize, formatCopyText, normalizeToppings } = require('../summary.js');

const settings = {
  sugars: ['全糖', '少糖', '半糖', '微糖', '無糖'],
  ices: ['全冰', '少冰', '微冰', '去冰', '溫', '熱'],
  toppings: [{ name: '波霸', price: 10 }, { name: '珍珠', price: 10 }, { name: '椰果', price: 10 }]
};
// 虛構的測試菜單
const menu = [
  { id: 'A', name: '測試奶茶', sort: 10 },
  { id: 'B', name: '測試綠茶', sort: 20 }
];
let n = 0;
function o(p) {
  n++;
  return Object.assign({ id: 'o' + n, roundId: 'R1', itemId: 'A', name: '測試奶茶', size: '大杯', sugar: '微糖', ice: '少冰', toppings: [], qty: 1, unitPrice: 55, drinker: '小明', orderedBy: '小明', status: '有效' }, p);
}

test('A2-1 五項一樣就合併，杯數相加', () => {
  const s = summarize([o({ drinker: '小明' }), o({ drinker: '小華', orderedBy: '小華', qty: 2 })], menu, settings);
  assert.equal(s.lines.length, 1);
  assert.equal(s.lines[0].qty, 3);
  assert.equal(s.lines[0].label, '測試奶茶・大杯・微糖・少冰');
});

test('A2-2 糖度不同分行', () => {
  const s = summarize([o(), o({ sugar: '半糖' })], menu, settings);
  assert.equal(s.lines.length, 2);
});

test('A2-3 冰塊不同分行', () => {
  const s = summarize([o(), o({ ice: '去冰' })], menu, settings);
  assert.equal(s.lines.length, 2);
});

test('A2-4 尺寸不同分行', () => {
  const s = summarize([o(), o({ size: '中杯', unitPrice: 40 })], menu, settings);
  assert.equal(s.lines.length, 2);
});

test('A2-5 加料不同分行', () => {
  const s = summarize([o(), o({ toppings: ['椰果'], unitPrice: 65 })], menu, settings);
  assert.equal(s.lines.length, 2);
  assert.ok(s.lines.some(l => l.label.endsWith('加椰果')));
});

test('A2-6 加料順序不同算同一款', () => {
  const s = summarize([o({ toppings: ['椰果', '珍珠'] }), o({ toppings: ['珍珠', '椰果'] })], menu, settings);
  assert.equal(s.lines.length, 1);
  assert.deepEqual(s.lines[0].toppings, ['珍珠', '椰果']);
});

test('A2-7 已刪除的單不計入', () => {
  const s = summarize([o(), o({ status: '已刪除', qty: 5 })], menu, settings);
  assert.equal(s.totalQty, 1);
});

test('A2-8 只算這一輪', () => {
  const s = summarize([o(), o({ roundId: 'R0', qty: 4 })], menu, settings, { roundId: 'R1' });
  assert.equal(s.totalQty, 1);
});

test('A2-9 用品項ID合併，不被品名文字差異拆開', () => {
  const s = summarize([o({ name: '測試奶茶' }), o({ name: '測試奶茶 ' })], menu, settings);
  assert.equal(s.lines.length, 1);
});

test('A2-10 排序：菜單順序 → 尺寸 → 糖度 → 冰塊', () => {
  const s = summarize([
    o({ itemId: 'B', name: '測試綠茶' }),
    o({ sugar: '無糖' }),
    o({ sugar: '全糖' }),
    o({ size: '中杯', unitPrice: 40 })
  ], menu, settings);
  assert.deepEqual(s.lines.map(l => [l.name, l.size, l.sugar]), [
    ['測試奶茶', '中杯', '微糖'], ['測試奶茶', '大杯', '全糖'], ['測試奶茶', '大杯', '無糖'], ['測試綠茶', '大杯', '微糖']
  ]);
});

test('A3 總杯數、總金額、依人金額', () => {
  const s = summarize([
    o({ drinker: '小明', qty: 2, unitPrice: 55 }),
    o({ drinker: '小華', orderedBy: '小華', qty: 1, unitPrice: 65, toppings: ['珍珠'] })
  ], menu, settings);
  assert.equal(s.totalQty, 3);
  assert.equal(s.totalAmount, 175);
  const p = Object.fromEntries(s.people.map(x => [x.name, x.amount]));
  assert.deepEqual(p, { 小明: 110, 小華: 65 });
});

test('A3 菜單改價不影響舊單（用下單當下存的單價）', () => {
  const orders = [o({ unitPrice: 55 })];
  const newMenu = [{ id: 'A', name: '測試奶茶', sort: 10, priceL: 99 }];
  assert.equal(summarize(orders, newMenu, settings).totalAmount, 55);
});

test('A15 幫別人點：照常計杯，金額算在喝的人，註明誰幫點', () => {
  const s = summarize([o({ drinker: '小華', orderedBy: '小明' }), o({ drinker: '小明' })], menu, settings);
  assert.equal(s.lines[0].qty, 2);
  const hua = s.people.find(p => p.name === '小華');
  assert.equal(hua.amount, 55);
  assert.equal(hua.items[0].orderedBy, '小明');
  assert.equal(s.people.find(p => p.name === '小明').items[0].orderedBy, '');
});

test('A7 複製文字：一行一款，最後一行總杯數', () => {
  const s = summarize([o({ qty: 3 }), o({ itemId: 'B', name: '測試綠茶', sugar: '無糖', ice: '去冰', unitPrice: 35 })], menu, settings);
  const t = formatCopyText(s, '測試店 團購').split('\n');
  assert.deepEqual(t, ['測試店 團購', '測試奶茶・大杯・微糖・少冰 × 3', '測試綠茶・大杯・無糖・去冰 × 1', '共 4 杯，$200']);
});

test('normalizeToppings 去重、照設定順序', () => {
  assert.deepEqual(normalizeToppings(['椰果', '波霸', '椰果'], settings), ['波霸', '椰果']);
  assert.deepEqual(normalizeToppings('椰果+珍珠', settings), ['珍珠', '椰果']);
  assert.deepEqual(normalizeToppings(null, settings), []);
});

test('空的訂單', () => {
  const s = summarize([], menu, settings);
  assert.equal(s.totalQty, 0);
  assert.equal(s.lines.length, 0);
});
