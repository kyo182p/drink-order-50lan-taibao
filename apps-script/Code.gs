/**
 * 團購點飲料：後端（Google Apps Script）
 * 資料存在綁定的 Google 試算表，四個工作表：菜單、設定、輪次、訂單。
 * 管理碼存在「專案設定 → 指令碼屬性」的 ADMIN_CODE，統計密碼存在 STATS_CODE，都不寫在程式裡。
 */

var SHEET = { menu: '菜單', settings: '設定', rounds: '輪次', orders: '訂單' };
var HEADERS = {
  menu: ['品項ID', '分類', '品名', '中杯價', '大杯價', '可選糖度', '可選冰塊', '可加料', '上架', '排序'],
  settings: ['鍵', '值'],
  rounds: ['輪次ID', '店名', '開單時間', '截止時間', '狀態'],
  orders: ['訂單ID', '日期', '輪次ID', '時間', '喝的人', '點單人', '品項ID', '品名', '尺寸', '糖度', '冰塊', '加料', '杯數', '單價', '備註', '修改碼雜湊', '狀態']
};
var TZ = 'Asia/Taipei';
var OC = {};
HEADERS.orders.forEach(function (h, i) { OC[h] = i; });
var SIZES = ['中杯', '大杯'];
var RATE_LIMIT_SEC = 3;

// <<SEED>> 由 tools/gen_menu.py 產生，不要手改
var SEED_MENU = [["D001", "找好茶", "茉莉綠茶", 30, 35, "", "", "是", "是", 10], ["D002", "找好茶", "阿薩姆紅茶", 30, 35, "", "", "是", "是", 20], ["D003", "找好茶", "四季春青茶", 30, 35, "", "", "是", "是", 30], ["D004", "找好茶", "黃金烏龍", 30, 35, "", "", "是", "是", 40], ["D005", "找好茶", "珍波椰青茶", 35, 45, "", "", "是", "是", 50], ["D006", "找好茶", "波霸紅", 35, 45, "", "", "是", "是", 60], ["D007", "找好茶", "波霸綠", 35, 45, "", "", "是", "是", 70], ["D008", "找好茶", "燕麥紅", 35, 45, "", "", "是", "是", 80], ["D009", "找好茶", "燕麥綠", 35, 45, "", "", "是", "是", 90], ["D010", "找好茶", "微檸檬紅", 35, 45, "", "", "是", "是", 100], ["D011", "找好茶", "微檸檬青", 35, 45, "", "", "是", "是", 110], ["D012", "找好茶", "麵茶紅", 40, 55, "", "", "是", "是", 120], ["D013", "找好茶", "麵茶烏", 40, 55, "", "", "是", "是", 130], ["D014", "找好茶", "檸檬綠", 40, 55, "", "", "是", "是", 140], ["D015", "找好茶", "梅の綠", 40, 55, "", "", "是", "是", 150], ["D016", "找好茶", "8冰綠", 40, 55, "", "", "是", "是", 160], ["D017", "找好茶", "情人茶", 40, 55, "", "", "是", "是", 170], ["D018", "找好茶", "多多綠", 40, 55, "", "全冰,少冰,微冰,去冰", "是", "是", 180], ["D019", "找好茶", "蜂蜜綠", 40, 55, "", "全冰,少冰,微冰,去冰", "是", "是", 190], ["D020", "找好茶", "旺來紅", 40, 55, "", "", "是", "是", 200], ["D021", "找好茶", "旺來青", 40, 55, "", "", "是", "是", 210], ["D022", "找好茶", "柚子紅", 40, 55, "", "", "是", "是", 220], ["D023", "找好茶", "柚子烏", 40, 55, "", "", "是", "是", 230], ["D024", "找好茶", "鮮柚綠（季節限定）", 50, 65, "", "全冰,少冰,微冰,去冰", "是", "是", 240], ["D025", "找奶茶", "奶茶", 40, 55, "", "", "是", "是", 250], ["D026", "找奶茶", "奶綠", 40, 55, "", "", "是", "是", 260], ["D027", "找奶茶", "烏龍奶", 40, 55, "", "", "是", "是", 270], ["D028", "找奶茶", "椰果奶茶", 40, 55, "", "", "是", "是", 280], ["D029", "找奶茶", "珍珠奶茶", 40, 55, "", "", "是", "是", 290], ["D030", "找奶茶", "波霸奶茶", 40, 55, "", "", "是", "是", 300], ["D031", "找奶茶", "燕麥奶茶", 40, 55, "", "", "是", "是", 310], ["D032", "找奶茶", "蜂蜜奶茶", 50, 65, "", "全冰,少冰,微冰,去冰", "是", "是", 320], ["D033", "找奶茶", "布丁奶茶", 50, 65, "", "", "是", "是", 330], ["D034", "找奶茶", "紅茶瑪奇朵", 40, 55, "", "", "是", "是", 340], ["D035", "找奶茶", "青茶瑪奇朵", 40, 55, "", "", "是", "是", 350], ["D036", "找奶茶", "阿華田", 40, 55, "", "", "是", "是", 360], ["D037", "找拿鐵", "紅茶拿鐵", 50, 65, "", "", "是", "是", 370], ["D038", "找拿鐵", "綠茶拿鐵", 50, 65, "", "", "是", "是", 380], ["D039", "找拿鐵", "重焙烏龍拿鐵", 50, 65, "", "", "是", "是", 390], ["D040", "找拿鐵", "珍珠紅茶拿鐵", 50, 65, "", "", "是", "是", 400], ["D041", "找拿鐵", "波霸紅茶拿鐵", 50, 65, "", "", "是", "是", 410], ["D042", "找拿鐵", "燕麥紅茶拿鐵", 50, 65, "", "", "是", "是", 420], ["D043", "找拿鐵", "波霸綠茶拿鐵", 50, 65, "", "", "是", "是", 430], ["D044", "找拿鐵", "燕麥重焙烏龍拿鐵", 50, 65, "", "", "是", "是", 440], ["D045", "找拿鐵", "布丁紅茶拿鐵", 55, 75, "", "", "是", "是", 450], ["D046", "找拿鐵", "阿華田拿鐵", 50, 65, "", "", "是", "是", 460], ["D047", "找拿鐵", "燕麥阿華田拿鐵", 50, 65, "", "", "是", "是", 470], ["D048", "找拿鐵", "麵茶紅茶拿鐵", 55, 75, "", "", "是", "是", 480], ["D049", "找新鮮", "蜜茶", 40, 55, "", "全冰,少冰,微冰,去冰", "是", "是", 490], ["D050", "找新鮮", "8冰茶", 40, 55, "", "", "是", "是", 500], ["D051", "找新鮮", "柚子茶", 40, 55, "", "", "是", "是", 510], ["D052", "找新鮮", "檸檬汁", 50, 65, "", "", "是", "是", 520], ["D053", "找新鮮", "葡萄柚汁（季節限定）", 50, 65, "", "全冰,少冰,微冰,去冰", "是", "是", 530], ["D054", "找新鮮", "金桔檸檬", 50, 65, "", "", "是", "是", 540], ["D055", "找新鮮", "檸檬梅汁", 50, 65, "", "", "是", "是", 550], ["D056", "找新鮮", "檸檬多多", 55, 75, "", "全冰,少冰,微冰,去冰", "是", "是", 560], ["D057", "找新鮮", "葡萄柚多多（季節限定）", 55, 75, "", "全冰,少冰,微冰,去冰", "是", "是", 570], ["D058", "找冰淇淋", "冰淇淋紅茶", 40, 55, "", "全冰,少冰,微冰,去冰", "否", "是", 580], ["D059", "找冰淇淋", "芒果青", 40, 55, "", "全冰,少冰,微冰,去冰", "否", "是", 590], ["D060", "找冰淇淋", "荔枝烏龍", 40, 55, "", "全冰,少冰,微冰,去冰", "否", "是", 600], ["D061", "找冰淇淋", "冰淇淋奶茶", 50, 65, "", "全冰,少冰,微冰,去冰", "否", "是", 610], ["D062", "找冰淇淋", "冰淇淋紅茶拿鐵", 55, 75, "", "全冰,少冰,微冰,去冰", "否", "是", 620], ["D063", "找冰淇淋", "冰淇淋麵茶紅茶拿鐵", 60, 80, "", "全冰,少冰,微冰,去冰", "否", "是", 630]];
var SEED_SETTINGS = [["店名", "50嵐 嘉義朴子店"], ["糖度選項", "全糖,少糖,半糖,微糖,無糖"], ["冰塊選項", "全冰,少冰,微冰,去冰,溫,熱"], ["加料選項", "波霸:10,珍珠:10,燕麥:10,椰果:10"], ["自動更新秒數", 20]];
// <</SEED>>

/* ---------- 入口 ---------- */

function doGet() {
  return json_({ ok: true, service: 'drink-order' });
}

function doPost(e) {
  var req;
  try {
    req = JSON.parse((e && e.postData && e.postData.contents) || '');
  } catch (x) {
    return json_({ ok: false, error: '送來的資料格式不對' });
  }
  try {
    return json_(handle_(req || {}));
  } catch (err) {
    if (err && err.userMessage) return json_({ ok: false, error: err.userMessage });
    console.error(err);
    return json_({ ok: false, error: '後端出錯了，再試一次' });
  }
}

function handle_(req) {
  switch (req.action) {
    case 'load': return load_(req);
    case 'stats': return stats_(req);
    case 'add': return withLock_(function () { return add_(req); });
    case 'edit': return withLock_(function () { return edit_(req); });
    case 'remove': return withLock_(function () { return remove_(req); });
    case 'openRound': return withLock_(function () { return openRound_(req); });
    case 'closeRound': return withLock_(function () { return closeRound_(req); });
    case 'checkAdmin': requireAdmin_(req.adminCode); return { ok: true };
    default: fail_('不認得的動作');
  }
}

/* ---------- 動作 ---------- */

/** 一般使用者：菜單、設定、目前輪次，和「自己這台裝置」這一輪的單。別人的單要用統計密碼看。 */
function load_(req) {
  var settings = readSettings_();
  var menu = readMenu_(settings);
  var round = currentRound_();
  var token = String(req.token || '');
  var current = round ? readOrders_().filter(function (o) { return o.roundId === round.id && o.status === '有效'; }) : [];
  var mine = [];
  if (/^[A-Za-z0-9_-]{16,100}$/.test(token)) {
    var hash = sha256_(token);
    mine = current.filter(function (o) { return o.hash === hash; }).map(publicOrder_);
  }
  return {
    ok: true, settings: settings, menu: menu, round: round, orders: mine, hot: hotItems_(current, menu),
    today: dateKey_(new Date()), serverTime: new Date().toISOString()
  };
}

/** 這一輪的熱銷前三名：依品項加總杯數（不分尺寸糖度冰塊），同杯數照菜單順序。只回品項和杯數，不含名字。 */
function hotItems_(orders, menu) {
  var qty = {};
  orders.forEach(function (o) { qty[o.itemId] = (qty[o.itemId] || 0) + o.qty; });
  var sort = {};
  menu.forEach(function (m) { sort[m.id] = m.sort; });
  return Object.keys(qty).filter(function (id) { return qty[id] > 0 && sort.hasOwnProperty(id); })
    .sort(function (a, b) { return qty[b] - qty[a] || sort[a] - sort[b]; })
    .slice(0, 3)
    .map(function (id, i) { return { itemId: id, qty: qty[id], rank: i + 1 }; });
}

/** 統計：要統計密碼（不分大小寫）。依「輪次」看（一輪可以跨好幾天）：回傳輪次清單（新到舊）和指定輪次的全部有效訂單。 */
function stats_(req) {
  requireStatsPass_(req.pass);
  var all = readOrders_().filter(function (o) { return o.status === '有效'; });
  var qty = {};
  all.forEach(function (o) { qty[o.roundId] = (qty[o.roundId] || 0) + o.qty; });
  var cur = currentRound_();
  var rounds = readRounds_().reverse().map(function (r) {
    var isCur = !!(cur && r.id === cur.id);
    return { id: r.id, openedAt: r.openedAt, deadline: r.deadline, status: isCur ? cur.status : r.status, current: isCur, qty: qty[r.id] || 0 };
  });
  var want = String(req.roundId || '');
  var roundId = rounds.some(function (r) { return r.id === want; }) ? want : (rounds[0] ? rounds[0].id : '');
  var settings = readSettings_();
  return {
    ok: true, roundId: roundId, rounds: rounds.slice(0, 100),
    orders: all.filter(function (o) { return o.roundId === roundId; }).map(publicOrder_),
    settings: settings, menu: readMenu_(settings), today: dateKey_(new Date())
  };
}

function add_(req) {
  var token = requireToken_(req.token);
  var round = requireOpenRound_(false);
  var hash = sha256_(token);
  var settings = readSettings_();
  var menu = readMenu_(settings);
  var o = validateOrder_(req.order, menu, settings);
  rateLimit_(hash);
  var id = 'O' + Utilities.getUuid().replace(/-/g, '').slice(0, 10);
  var now = new Date();
  var rec = {
    '訂單ID': id, '日期': dateKey_(now), '輪次ID': round.id, '時間': now, '喝的人': o.drinker, '點單人': o.orderedBy,
    '品項ID': o.itemId, '品名': o.name, '尺寸': o.size, '糖度': o.sugar, '冰塊': o.ice, '加料': o.toppings.join('+'),
    '杯數': o.qty, '單價': o.unitPrice, '備註': o.note, '修改碼雜湊': hash, '狀態': '有效'
  };
  sheet_('orders').appendRow(HEADERS.orders.map(function (h) { return safeCell_(rec[h]); }));
  return { ok: true, orderId: id, unitPrice: o.unitPrice };
}

function edit_(req) {
  var isAdmin = checkAdmin_(req.adminCode);
  requireOpenRound_(isAdmin);
  var found = findOrderRow_(req.orderId);
  authorize_(found, req.token, isAdmin);
  var settings = readSettings_();
  var menu = readMenu_(settings);
  var o = validateOrder_(req.order, menu, settings);
  var values = [o.drinker, o.orderedBy, o.itemId, o.name, o.size, o.sugar, o.ice,
    o.toppings.join('+'), o.qty, o.unitPrice, o.note].map(safeCell_);
  sheet_('orders').getRange(found.rowIndex, OC['喝的人'] + 1, 1, values.length).setValues([values]);
  return { ok: true, orderId: req.orderId, unitPrice: o.unitPrice };
}

function remove_(req) {
  var isAdmin = checkAdmin_(req.adminCode);
  requireOpenRound_(isAdmin);
  var found = findOrderRow_(req.orderId);
  authorize_(found, req.token, isAdmin);
  sheet_('orders').getRange(found.rowIndex, HEADERS.orders.indexOf('狀態') + 1).setValue('已刪除');
  return { ok: true };
}

function openRound_(req) {
  requireRoundManager_(req);
  var sh = sheet_('rounds');
  var statusCol = HEADERS.rounds.indexOf('狀態') + 1;
  var last = sh.getLastRow();
  if (last >= 2) {
    var st = sh.getRange(2, statusCol, last - 1, 1).getValues();
    for (var i = 0; i < st.length; i++) {
      if (st[i][0] === '開放') sh.getRange(i + 2, statusCol).setValue('已截止');
    }
  }
  var deadline = '';
  if (req.deadline) {
    var d = new Date(req.deadline);
    if (isNaN(d.getTime())) fail_('截止時間看不懂');
    deadline = d;
  }
  var settings = readSettings_();
  var id = 'R' + Utilities.formatDate(new Date(), TZ, 'yyyyMMdd-HHmmss') + '-' + Utilities.getUuid().slice(0, 4);
  sh.appendRow([id, settings.storeName, new Date(), deadline, '開放'].map(safeCell_));
  return { ok: true, roundId: id };
}

function closeRound_(req) {
  requireRoundManager_(req);
  var sh = sheet_('rounds');
  var last = sh.getLastRow();
  if (last < 2) fail_('還沒有任何一輪');
  sh.getRange(last, HEADERS.rounds.indexOf('狀態') + 1).setValue('已截止');
  return { ok: true };
}

/* ---------- 驗證 ---------- */

function validateOrder_(input, menu, settings) {
  if (!input || typeof input !== 'object') fail_('沒有收到訂單內容');
  var item = null;
  for (var i = 0; i < menu.length; i++) if (menu[i].id === input.itemId && menu[i].active) item = menu[i];
  if (!item) fail_('菜單上沒有這個品項');

  var size = String(input.size || '');
  if (SIZES.indexOf(size) < 0) fail_('還沒選尺寸');
  var base = size === '中杯' ? item.priceM : item.priceL;
  if (base === null) fail_('這個品項沒有' + size);

  var sugar = String(input.sugar || '');
  if (item.sugars.indexOf(sugar) < 0) fail_('還沒選糖度');
  var ice = String(input.ice || '');
  if (item.ices.indexOf(ice) < 0) fail_('還沒選冰塊');

  var toppings = normalizeToppings_(input.toppings, settings);
  if (toppings.length && !item.toppingsAllowed) fail_('這個品項不能加料');
  var topPrice = 0;
  toppings.forEach(function (t) {
    var opt = settings.toppings.filter(function (x) { return x.name === t; })[0];
    if (!opt) fail_('沒有這個加料：' + t);
    topPrice += opt.price;
  });

  var qty = Number(input.qty);
  if (!(qty === Math.floor(qty) && qty >= 1 && qty <= 20)) fail_('杯數要 1 到 20');

  var drinker = cleanText_(input.drinker);
  var orderedBy = cleanText_(input.orderedBy);
  if (!drinker) fail_('還沒填喝的人');
  if (!orderedBy) fail_('還沒填你的名字');
  if (drinker.length > 20 || orderedBy.length > 20) fail_('名字最多 20 個字');
  var note = cleanText_(input.note);
  if (note.length > 50) fail_('備註最多 50 個字');

  return {
    itemId: item.id, name: item.name, size: size, sugar: sugar, ice: ice, toppings: toppings,
    qty: qty, unitPrice: base + topPrice, note: note, drinker: drinker, orderedBy: orderedBy
  };
}

function normalizeToppings_(list, settings) {
  if (!list) return [];
  if (!Array.isArray(list)) list = String(list).split('+');
  var names = settings.toppings.map(function (t) { return t.name; });
  var seen = {};
  var out = [];
  list.forEach(function (t) {
    t = cleanText_(t);
    if (!t || seen[t]) return;
    if (names.indexOf(t) < 0) fail_('沒有這個加料：' + t);
    seen[t] = true;
    out.push(t);
  });
  out.sort(function (a, b) { return names.indexOf(a) - names.indexOf(b); });
  return out;
}

function cleanText_(v) {
  return String(v === undefined || v === null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, '').trim();
}

/** 防公式注入：開頭是 = + - @ 的文字前面加單引號，試算表會當成純文字 */
function safeCell_(v) {
  if (typeof v === 'string' && /^[=+\-@]/.test(v)) return "'" + v;
  return v;
}

/* ---------- 讀試算表 ---------- */

function readSettings_() {
  var rows = sheet_('settings').getDataRange().getValues().slice(1);
  var map = {};
  rows.forEach(function (r) { if (r[0] !== '') map[String(r[0]).trim()] = r[1]; });
  var split = function (v) {
    return String(v || '').split(/[,，、]/).map(function (s) { return s.trim(); }).filter(String);
  };
  var toppings = split(map['加料選項']).map(function (s) {
    var p = s.split(/[:：]/);
    return { name: p[0].trim(), price: Number(p[1] || 0) || 0 };
  });
  return {
    storeName: String(map['店名'] || '飲料店'),
    sugars: split(map['糖度選項']),
    ices: split(map['冰塊選項']),
    toppings: toppings,
    refreshSec: Math.max(10, Number(map['自動更新秒數']) || 20)
  };
}

function readMenu_(settings) {
  var rows = sheet_('menu').getDataRange().getValues().slice(1);
  var split = function (v) {
    return String(v || '').split(/[,，、]/).map(function (s) { return s.trim(); }).filter(String);
  };
  var price = function (v) { return v === '' || v === null || isNaN(Number(v)) ? null : Number(v); };
  return rows.filter(function (r) { return String(r[0]).trim() !== ''; }).map(function (r) {
    var sugars = split(r[5]);
    var ices = split(r[6]);
    return {
      id: String(r[0]).trim(),
      category: String(r[1]).trim(),
      name: String(r[2]).trim(),
      priceM: price(r[3]),
      priceL: price(r[4]),
      sugars: sugars.length ? sugars.filter(function (s) { return settings.sugars.indexOf(s) >= 0; }) : settings.sugars.slice(),
      ices: ices.length ? ices.filter(function (s) { return settings.ices.indexOf(s) >= 0; }) : settings.ices.slice(),
      toppingsAllowed: String(r[7]).trim() === '是',
      active: String(r[8]).trim() !== '否',
      sort: Number(r[9]) || 0
    };
  }).sort(function (a, b) { return a.sort - b.sort; });
}

function currentRound_() {
  var sh = sheet_('rounds');
  var last = sh.getLastRow();
  if (last < 2) return null;
  var r = sh.getRange(last, 1, 1, HEADERS.rounds.length).getValues()[0];
  var deadline = r[3] instanceof Date ? r[3] : (r[3] ? new Date(r[3]) : null);
  if (deadline && isNaN(deadline.getTime())) deadline = null;
  var closed = r[4] === '已截止' || (deadline && new Date() > deadline);
  return {
    id: String(r[0]),
    storeName: String(r[1]),
    openedAt: toIso_(r[2]),
    deadline: deadline ? deadline.toISOString() : null,
    status: closed ? '已截止' : '開放'
  };
}

function readOrders_() {
  var rows = sheet_('orders').getDataRange().getValues().slice(1);
  return rows.map(function (r, i) {
    var c = function (h) { return r[OC[h]]; };
    var time = c('時間');
    var date = c('日期');
    if (date instanceof Date) date = dateKey_(date);
    date = String(date || '');
    if (!date && time) date = dateKey_(time instanceof Date ? time : new Date(time));
    return {
      rowIndex: i + 2,
      id: String(c('訂單ID')), date: date, roundId: String(c('輪次ID')), time: toIso_(time),
      drinker: String(c('喝的人')), orderedBy: String(c('點單人')), itemId: String(c('品項ID')), name: String(c('品名')),
      size: String(c('尺寸')), sugar: String(c('糖度')), ice: String(c('冰塊')),
      toppings: String(c('加料') || '').split('+').filter(String),
      qty: Number(c('杯數')) || 0, unitPrice: Number(c('單價')) || 0, note: String(c('備註') || ''),
      hash: String(c('修改碼雜湊')), status: String(c('狀態'))
    };
  }).filter(function (o) { return o.id !== ''; });
}

function readRounds_() {
  var rows = sheet_('rounds').getDataRange().getValues().slice(1);
  return rows.filter(function (r) { return String(r[0]) !== ''; }).map(function (r) {
    return { id: String(r[0]), openedAt: toIso_(r[2]), deadline: r[3] ? toIso_(r[3]) : null, status: String(r[4]) };
  });
}

function publicOrder_(o) {
  return {
    id: o.id, date: o.date, roundId: o.roundId, time: o.time, drinker: o.drinker, orderedBy: o.orderedBy,
    itemId: o.itemId, name: o.name, size: o.size, sugar: o.sugar, ice: o.ice, toppings: o.toppings,
    qty: o.qty, unitPrice: o.unitPrice, note: o.note, status: o.status
  };
}

function findOrderRow_(orderId) {
  var all = readOrders_();
  for (var i = 0; i < all.length; i++) if (all[i].id === String(orderId || '')) return all[i];
  fail_('找不到這筆單');
}

/* ---------- 權限 ---------- */

function requireToken_(token) {
  token = String(token || '');
  if (!/^[A-Za-z0-9_-]{16,100}$/.test(token)) fail_('缺少修改碼，請重新整理頁面');
  return token;
}

function authorize_(order, token, isAdmin) {
  if (isAdmin) return;
  if (order.status !== '有效') fail_('這筆單已經刪掉了');
  if (sha256_(requireToken_(token)) !== order.hash) fail_('只能改自己送出的單');
}

function checkAdmin_(code) {
  if (!code) return false;
  var real = PropertiesService.getScriptProperties().getProperty('ADMIN_CODE');
  if (!real) return false;
  return sha256_(String(code)) === sha256_(real);
}

function requireAdmin_(code) {
  var real = PropertiesService.getScriptProperties().getProperty('ADMIN_CODE');
  if (!real) fail_('還沒設定管理碼（指令碼屬性 ADMIN_CODE）');
  if (!checkAdmin_(code)) fail_('管理碼不對');
}

/** 開單、截止：管理碼或統計密碼都可以 */
function requireRoundManager_(req) {
  if (checkAdmin_(req.adminCode)) return;
  requireStatsPass_(req.pass);
}

function requireStatsPass_(pass) {
  var real = PropertiesService.getScriptProperties().getProperty('STATS_CODE');
  if (!real) fail_('還沒設定統計密碼（指令碼屬性 STATS_CODE）');
  var a = String(pass || '').trim().toLowerCase();
  if (!a || sha256_(a) !== sha256_(String(real).trim().toLowerCase())) fail_('密碼不對');
}

function requireOpenRound_(isAdmin) {
  var round = currentRound_();
  if (!round) fail_('還沒開單');
  if (round.status !== '開放' && !isAdmin) fail_('這一輪已截止');
  return round;
}

function rateLimit_(hash) {
  var cache = CacheService.getScriptCache();
  var key = 'rl_' + hash.slice(0, 32);
  if (cache.get(key)) fail_('送太快了，等幾秒再按一次');
  cache.put(key, '1', RATE_LIMIT_SEC);
}

/* ---------- 工具 ---------- */

function withLock_(fn) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) fail_('現在很多人同時送出，再按一次');
  try { return fn(); } finally { lock.releaseLock(); }
}

function sheet_(key) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(SHEET[key]);
  if (!sh) fail_('試算表缺少「' + SHEET[key] + '」工作表，請先執行 setup()');
  return sh;
}

function sha256_(s) {
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s, Utilities.Charset.UTF_8);
  return bytes.map(function (b) { return ((b + 256) % 256).toString(16); })
    .map(function (h) { return h.length === 1 ? '0' + h : h; }).join('');
}

function dateKey_(d) {
  return Utilities.formatDate(d, TZ, 'yyyy-MM-dd');
}

function toIso_(v) {
  if (v instanceof Date) return v.toISOString();
  if (!v) return '';
  var d = new Date(v);
  return isNaN(d.getTime()) ? String(v) : d.toISOString();
}

function fail_(msg) {
  var e = new Error(msg);
  e.userMessage = msg;
  throw e;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

/* ---------- 初始化：在 Apps Script 編輯器手動執行一次 ---------- */

function setup() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  Object.keys(SHEET).forEach(function (key) {
    var sh = ss.getSheetByName(SHEET[key]) || ss.insertSheet(SHEET[key]);
    if (sh.getLastRow() === 0) {
      sh.getRange(1, 1, 1, HEADERS[key].length).setValues([HEADERS[key]]).setFontWeight('bold');
      sh.setFrozenRows(1);
    }
  });
  var menu = ss.getSheetByName(SHEET.menu);
  if (menu.getLastRow() < 2 && SEED_MENU.length) {
    menu.getRange(2, 1, SEED_MENU.length, SEED_MENU[0].length).setValues(SEED_MENU);
  }
  var settings = ss.getSheetByName(SHEET.settings);
  if (settings.getLastRow() < 2 && SEED_SETTINGS.length) {
    settings.getRange(2, 1, SEED_SETTINGS.length, 2).setValues(SEED_SETTINGS);
  }
  // 訂單表的時間、輪次表的時間欄設成文字以外的日期格式
  ss.getSheetByName(SHEET.orders).getRange('B:B').setNumberFormat('@');
  ss.getSheetByName(SHEET.orders).getRange('D:D').setNumberFormat('yyyy/MM/dd HH:mm:ss');
  ss.getSheetByName(SHEET.rounds).getRange('C:D').setNumberFormat('yyyy/MM/dd HH:mm');
  var props = PropertiesService.getScriptProperties();
  var missing = ['ADMIN_CODE', 'STATS_CODE'].filter(function (k) { return !props.getProperty(k); });
  console.log('setup 完成。' + (missing.length ? '請到「專案設定 → 指令碼屬性」新增：' + missing.join('、') : '管理碼、統計密碼都已設定。'));
}
