/* 假後端模式（網址加 ?mock=1）：把真正的 apps-script/Code.gs 放在瀏覽器裡跑，資料存在 localStorage。
 * 其他參數：
 *   reset=1     清掉假資料重來
 *   noround=1   重來時不自動開第一輪（看「還沒開單」畫面）
 *   demo=1      重來時放幾筆示範訂單
 *   fail=load|submit|all  模擬後端連不到
 *   delay=毫秒  模擬網路延遲（預設 250）
 * 假後端的管理碼是 0000，統計密碼是 demo。 */
(function () {
  'use strict';
  var params = new URLSearchParams(location.search);
  var DB_KEY = 'drinkOrderMock.db.v2';
  var delay = Number(params.get('delay') || 250);
  var fail = params.get('fail') || '';

  function loadScript(src) {
    return new Promise(function (ok, bad) {
      var s = document.createElement('script');
      s.src = src; s.onload = ok; s.onerror = bad;
      document.head.appendChild(s);
    });
  }

  if (params.get('reset') === '1') {
    try { Object.keys(localStorage).filter(function (k) { return k.indexOf('drinkOrderMock.') === 0; }).forEach(function (k) { localStorage.removeItem(k); }); } catch (e) { /* 忽略 */ }
  }

  var code = null;
  var ready = Promise.all([loadScript('mock/fake-gas.js'), loadScript('mock/mock-data.js'),
    fetch('apps-script/Code.gs').then(function (r) { if (!r.ok) throw new Error('no Code.gs'); return r.text(); })])
    .then(function (res) {
      var src = res[2];
      var gas = window.FakeGas.createGas({
        props: { ADMIN_CODE: '0000', STATS_CODE: 'demo' },
        persist: {
          load: function () { try { return JSON.parse(localStorage.getItem(DB_KEY) || 'null'); } catch (e) { return null; } },
          save: function (d) { try { localStorage.setItem(DB_KEY, JSON.stringify(d)); } catch (e) { /* 忽略 */ } }
        }
      });
      code = window.FakeGas.loadCodeGs(src, gas);
      var fresh = !gas.__book.getSheetByName('菜單');
      if (fresh) {
        code.setup();
        if (params.get('noround') !== '1') code.handle_({ action: 'openRound', adminCode: '0000' });
        if (params.get('demo') === '1') seedDemo();
      }
    });

  function seedDemo() {
    var demo = [
      ['小明', '小明', 'D030', '大杯', '微糖', '少冰', []],
      ['小華', '小明', 'D030', '大杯', '微糖', '少冰', []],
      ['小華', '小華', 'D003', '中杯', '無糖', '去冰', []],
      ['小美', '小美', 'D037', '大杯', '半糖', '少冰', ['珍珠']]
    ];
    demo.forEach(function (d, i) {
      code.handle_({ action: 'add', token: 'demo-token-000000000' + i, order: { drinker: d[0], orderedBy: d[1], itemId: d[2], size: d[3], sugar: d[4], ice: d[5], toppings: d[6], qty: 1 } });
    });
  }

  function call(body) {
    return ready.then(function () {
      return new Promise(function (ok, bad) {
        setTimeout(function () {
          var isWrite = body.action === 'add' || body.action === 'edit' || body.action === 'remove';
          if (fail === 'all' || (fail === 'load' && body.action === 'load') || (fail === 'submit' && isWrite)) {
            bad({ net: true, message: 'mock offline' });
            return;
          }
          var out = code.doPost({ postData: { contents: JSON.stringify(body) } });
          ok(JSON.parse(out.getContent()));
        }, delay);
      });
    });
  }

  window.MockBackend = { ready: ready, call: call };
})();
