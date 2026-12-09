/* 假的 Google Apps Script 服務：讓 Code.gs 在瀏覽器（?mock=1）和 Node 單元測試裡照原樣執行。
 * 只實作 Code.gs 用到的部分。試算表資料存在記憶體，可選擇存進 localStorage。 */
(function (root) {
  'use strict';

  /* ---- 同步 SHA-256（Utilities.computeDigest 是同步的，瀏覽器 WebCrypto 是非同步，所以自己算） ---- */
  function sha256Bytes(str) {
    var msg = unescape(encodeURIComponent(str));
    var K = [0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2];
    var H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    var bytes = [];
    for (var i = 0; i < msg.length; i++) bytes.push(msg.charCodeAt(i));
    var bitLen = bytes.length * 8;
    bytes.push(0x80);
    while (bytes.length % 64 !== 56) bytes.push(0);
    for (var s = 7; s >= 0; s--) bytes.push(s >= 4 ? 0 : (bitLen >>> (s * 8)) & 0xff);
    var W = new Array(64);
    for (var off = 0; off < bytes.length; off += 64) {
      for (var t = 0; t < 16; t++) W[t] = (bytes[off + t * 4] << 24) | (bytes[off + t * 4 + 1] << 16) | (bytes[off + t * 4 + 2] << 8) | bytes[off + t * 4 + 3];
      for (t = 16; t < 64; t++) {
        var x = W[t - 15], y = W[t - 2];
        var s0 = ((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3);
        var s1 = ((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10);
        W[t] = (W[t - 16] + s0 + W[t - 7] + s1) | 0;
      }
      var a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
      for (t = 0; t < 64; t++) {
        var S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
        var ch = (e & f) ^ (~e & g);
        var t1 = (h + S1 + ch + K[t] + W[t]) | 0;
        var S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
        var maj = (a & b) ^ (a & c) ^ (b & c);
        var t2 = (S0 + maj) | 0;
        h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
      }
      H = [(H[0] + a) | 0, (H[1] + b) | 0, (H[2] + c) | 0, (H[3] + d) | 0, (H[4] + e) | 0, (H[5] + f) | 0, (H[6] + g) | 0, (H[7] + h) | 0];
    }
    var out = [];
    H.forEach(function (v) { for (var k = 3; k >= 0; k--) { var by = (v >>> (k * 8)) & 0xff; out.push(by > 127 ? by - 256 : by); } });
    return out; // 與 Apps Script 一樣是有號位元組
  }

  /* ---- 試算表 ---- */
  function colToNum(s) { var n = 0; for (var i = 0; i < s.length; i++) n = n * 26 + (s.charCodeAt(i) - 64); return n; }

  function Sheet(name, book) { this.name = name; this.rows = []; this.book = book; this.writes = []; }
  Sheet.prototype.getName = function () { return this.name; };
  Sheet.prototype.getLastRow = function () { return this.rows.length; };
  Sheet.prototype.getLastColumn = function () { return this.rows.reduce(function (m, r) { return Math.max(m, r.length); }, 0); };
  Sheet.prototype.appendRow = function (vals) { this.rows.push(vals.slice()); this.writes.push(vals.slice()); this.book.save(); return this; };
  Sheet.prototype.setFrozenRows = function () { return this; };
  Sheet.prototype.getDataRange = function () { return new Range(this, 1, 1, Math.max(1, this.getLastRow()), Math.max(1, this.getLastColumn())); };
  Sheet.prototype.getRange = function (a, b, c, d) {
    if (typeof a === 'string') {
      var m = /^([A-Z]+):([A-Z]+)$/.exec(a);
      var c1 = colToNum(m[1]), c2 = colToNum(m[2]);
      return new Range(this, 1, c1, Math.max(1, this.getLastRow()), c2 - c1 + 1);
    }
    return new Range(this, a, b, c || 1, d || 1);
  };

  /** 模擬試算表讀值：單引號開頭的是純文字（讀回時去掉單引號）；沒加單引號的 = 開頭會被當公式 */
  function readCell(v) {
    if (typeof v === 'string') {
      if (v.charAt(0) === "'") return v.slice(1);
      if (v.charAt(0) === '=') return '#公式已執行';
    }
    return v === undefined ? '' : v;
  }

  function Range(sheet, row, col, nr, nc) { this.sheet = sheet; this.row = row; this.col = col; this.nr = nr; this.nc = nc; }
  Range.prototype.getValues = function () {
    var out = [];
    for (var r = 0; r < this.nr; r++) {
      var src = this.sheet.rows[this.row - 1 + r] || [];
      var line = [];
      for (var c = 0; c < this.nc; c++) line.push(readCell(src[this.col - 1 + c]));
      out.push(line);
    }
    return out;
  };
  Range.prototype.setValues = function (vals) {
    for (var r = 0; r < vals.length; r++) {
      var idx = this.row - 1 + r;
      while (this.sheet.rows.length <= idx) this.sheet.rows.push([]);
      for (var c = 0; c < vals[r].length; c++) this.sheet.rows[idx][this.col - 1 + c] = vals[r][c];
      this.sheet.writes.push(vals[r].slice());
    }
    this.sheet.book.save();
    return this;
  };
  Range.prototype.setValue = function (v) { return this.setValues([[v]]); };
  Range.prototype.setFontWeight = function () { return this; };
  Range.prototype.setNumberFormat = function () { return this; };

  function Book(persist) { this.sheets = {}; this.persist = persist; }
  Book.prototype.getSheetByName = function (n) { return this.sheets[n] || null; };
  Book.prototype.insertSheet = function (n) { this.sheets[n] = new Sheet(n, this); this.save(); return this.sheets[n]; };
  Book.prototype.save = function () { if (this.persist) this.persist.save(this.dump()); };
  Book.prototype.dump = function () {
    var o = {};
    var self = this;
    Object.keys(this.sheets).forEach(function (k) {
      o[k] = self.sheets[k].rows.map(function (r) {
        return r.map(function (v) { return v instanceof Date ? { __d: v.toISOString() } : v; });
      });
    });
    return o;
  };
  Book.prototype.restore = function (o) {
    var self = this;
    Object.keys(o || {}).forEach(function (k) {
      var sh = new Sheet(k, self);
      sh.rows = o[k].map(function (r) { return r.map(function (v) { return v && v.__d ? new Date(v.__d) : v; }); });
      self.sheets[k] = sh;
    });
  };

  /**
   * 建立一組假的 Apps Script 全域物件。
   * opts.persist = {load(): data|null, save(data)}；opts.props = 指令碼屬性；opts.now() 可換掉時間
   */
  function createGas(opts) {
    opts = opts || {};
    var book = new Book(opts.persist);
    if (opts.persist) book.restore(opts.persist.load());
    var props = Object.assign({}, opts.props || {});
    var cache = {};
    var now = opts.now || function () { return Date.now(); };
    var lockState = { held: false, acquired: 0, released: 0 };
    var uuidN = 0;

    var gas = {
      __book: book,
      __lock: lockState,
      __props: props,
      SpreadsheetApp: { getActiveSpreadsheet: function () { return book; } },
      LockService: {
        getScriptLock: function () {
          return {
            tryLock: function () { if (lockState.held) return false; lockState.held = true; lockState.acquired++; return true; },
            waitLock: function () { if (lockState.held) throw new Error('lock busy'); lockState.held = true; lockState.acquired++; },
            releaseLock: function () { lockState.held = false; lockState.released++; }
          };
        }
      },
      CacheService: {
        getScriptCache: function () {
          return {
            get: function (k) { var e = cache[k]; return e && e.exp > now() ? e.v : null; },
            put: function (k, v, sec) { cache[k] = { v: v, exp: now() + (sec || 600) * 1000 }; }
          };
        }
      },
      PropertiesService: {
        getScriptProperties: function () {
          return {
            getProperty: function (k) { return props.hasOwnProperty(k) ? props[k] : null; },
            setProperty: function (k, v) { props[k] = String(v); }
          };
        }
      },
      Utilities: {
        DigestAlgorithm: { SHA_256: 'SHA_256' },
        Charset: { UTF_8: 'UTF_8' },
        computeDigest: function (alg, s) { return sha256Bytes(String(s)); },
        getUuid: function () {
          uuidN++;
          var r = Math.random().toString(16).slice(2) + Date.now().toString(16) + uuidN.toString(16);
          r = (r + '00000000000000000000000000000000').slice(0, 32);
          return r.slice(0, 8) + '-' + r.slice(8, 12) + '-' + r.slice(12, 16) + '-' + r.slice(16, 20) + '-' + r.slice(20, 32);
        },
        formatDate: function (d, tz, fmt) {
          // 只支援 Code.gs 用到的格式；Asia/Taipei 固定 UTC+8
          var shift = tz === 'Asia/Taipei' ? 8 * 3600 * 1000 : 0;
          var t = new Date(d.getTime() + shift);
          var p = function (n) { return String(n).padStart(2, '0'); };
          return fmt.replace('yyyy', t.getUTCFullYear()).replace('MM', p(t.getUTCMonth() + 1)).replace('dd', p(t.getUTCDate()))
            .replace('HH', p(t.getUTCHours())).replace('mm', p(t.getUTCMinutes())).replace('ss', p(t.getUTCSeconds()));
        }
      },
      ContentService: {
        MimeType: { JSON: 'json' },
        createTextOutput: function (s) { return { content: s, setMimeType: function () { return this; }, getContent: function () { return this.content; } }; }
      },
      console: { log: function () {}, error: function () {} }
    };
    return gas;
  }

  /** 把 Code.gs 原始碼放進假環境執行，回傳裡面的函式 */
  function loadCodeGs(source, gas) {
    var names = Object.keys(gas).filter(function (k) { return k.slice(0, 2) !== '__'; });
    var fn = new Function(names.join(','), source + '\n;return { doGet: doGet, doPost: doPost, setup: setup, handle_: handle_, validateOrder_: validateOrder_, safeCell_: safeCell_, readMenu_: readMenu_, readSettings_: readSettings_ };');
    return fn.apply(null, names.map(function (k) { return gas[k]; }));
  }

  var api = { createGas: createGas, loadCodeGs: loadCodeGs, sha256Bytes: sha256Bytes };
  root.FakeGas = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
