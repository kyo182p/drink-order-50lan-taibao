/* 合計：純函式，網頁和單元測試共用 */
(function (root) {
  'use strict';

  var SIZE_ORDER = ['中杯', '大杯'];

  function toppingNames(settings) {
    return ((settings && settings.toppings) || []).map(function (t) { return t.name; });
  }

  /** 加料去重、照設定表順序排好（「椰果+珍珠」與「珍珠+椰果」視為同一款） */
  function normalizeToppings(list, settings) {
    var names = toppingNames(settings);
    var arr = Array.isArray(list) ? list : String(list || '').split('+');
    var seen = {};
    var out = [];
    arr.forEach(function (t) {
      t = String(t || '').trim();
      if (t && !seen[t]) { seen[t] = true; out.push(t); }
    });
    out.sort(function (a, b) {
      var ia = names.indexOf(a), ib = names.indexOf(b);
      if (ia < 0) ia = 999;
      if (ib < 0) ib = 999;
      return ia - ib || (a < b ? -1 : a > b ? 1 : 0);
    });
    return out;
  }

  function idx(list, v) {
    var i = (list || []).indexOf(v);
    return i < 0 ? 999 : i;
  }

  /** 一款飲料的顯示文字：波霸奶茶・大杯・微糖・少冰・加珍珠 */
  function lineLabel(parts) {
    var s = [parts.name, parts.size, parts.sugar, parts.ice].filter(Boolean).join('・');
    if (parts.toppings && parts.toppings.length) s += '・加' + parts.toppings.join('＋');
    return s;
  }

  /**
   * @param orders  訂單陣列（含已刪除也可以，會略過）
   * @param menu    菜單陣列 {id, name, sort}
   * @param settings {sugars, ices, toppings}
   * @param opts    {roundId} 只算這一輪
   */
  function summarize(orders, menu, settings, opts) {
    opts = opts || {};
    var byId = {};
    (menu || []).forEach(function (m) { byId[m.id] = m; });
    var valid = (orders || []).filter(function (o) {
      if (o.status && o.status !== '有效') return false;
      if (opts.roundId && o.roundId !== opts.roundId) return false;
      return Number(o.qty) > 0;
    });

    var lines = {};
    var people = {};
    valid.forEach(function (o) {
      var tops = normalizeToppings(o.toppings, settings);
      var key = [o.itemId, o.size, o.sugar, o.ice, tops.join('+')].join('|');
      var m = byId[o.itemId];
      var name = m ? m.name : o.name;
      var qty = Number(o.qty);
      var amount = Number(o.unitPrice || 0) * qty;
      if (!lines[key]) {
        lines[key] = {
          key: key, itemId: o.itemId, name: name, size: o.size, sugar: o.sugar, ice: o.ice,
          toppings: tops, qty: 0, amount: 0,
          _sort: [m ? Number(m.sort) || 0 : 999999, idx(SIZE_ORDER, o.size),
            idx(settings && settings.sugars, o.sugar), idx(settings && settings.ices, o.ice), tops.join('+')]
        };
      }
      lines[key].qty += qty;
      lines[key].amount += amount;

      var drinker = String(o.drinker || '').trim();
      if (!people[drinker]) people[drinker] = { name: drinker, qty: 0, amount: 0, items: [] };
      var p = people[drinker];
      p.qty += qty;
      p.amount += amount;
      var orderedBy = String(o.orderedBy || '').trim();
      p.items.push({
        orderId: o.id,
        label: lineLabel({ name: name, size: o.size, sugar: o.sugar, ice: o.ice, toppings: tops }),
        note: o.note || '',
        qty: qty,
        amount: amount,
        orderedBy: orderedBy && orderedBy !== drinker ? orderedBy : ''
      });
    });

    var lineArr = Object.keys(lines).map(function (k) { return lines[k]; });
    lineArr.sort(function (a, b) {
      for (var i = 0; i < a._sort.length; i++) {
        if (a._sort[i] < b._sort[i]) return -1;
        if (a._sort[i] > b._sort[i]) return 1;
      }
      return 0;
    });
    lineArr.forEach(function (l) { l.label = lineLabel(l); delete l._sort; });

    var personArr = Object.keys(people).map(function (k) { return people[k]; });
    personArr.sort(function (a, b) { return a.name.localeCompare(b.name, 'zh-Hant'); });

    return {
      lines: lineArr,
      people: personArr,
      totalQty: lineArr.reduce(function (s, l) { return s + l.qty; }, 0),
      totalAmount: lineArr.reduce(function (s, l) { return s + l.amount; }, 0)
    };
  }

  /** 複製用的純文字：一行一款，最後一行總杯數 */
  function formatCopyText(sum, title) {
    var out = [];
    if (title) out.push(title);
    sum.lines.forEach(function (l) { out.push(l.label + ' × ' + l.qty); });
    out.push('共 ' + sum.totalQty + ' 杯，$' + sum.totalAmount);
    return out.join('\n');
  }

  var api = { summarize: summarize, formatCopyText: formatCopyText, normalizeToppings: normalizeToppings, lineLabel: lineLabel };
  root.DrinkSummary = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
