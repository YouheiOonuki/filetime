// 開いた時点で例の結果が見える（日英。yorozu-plans Q-2248）。main.js を小さな偽の画面で動かし、
// 例が欄の値・保存・リンク・コピーに入らないことを見る。今の時刻はここで決めるので、日付が進んでも結果は変わらない
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const EXAMPLE = 'pwdLastSet: 134347122000000000';
const UTC = '2026-09-24 08:30:00';
const PAGES = { ja: 'index.html', en: 'en/index.html' };
const MARK = { ja: '<span class="example-mark">例</span>', en: '<span class="example-mark">Example</span>' };

function open(lang, { now = '2026-12-22T00:00:00Z', hash = '' } = {}) {
  const els = {}, docOn = {}, store = {}, copied = [], urls = [], chips = [];
  let used = 0;
  const el = (attrs = {}) => {
    const on = {};
    return {
      value: '', innerHTML: '', textContent: '', options: [],
      addEventListener(t, f) { (on[t] ||= []).push(f); },
      fire(t) { (on[t] || []).forEach((f) => f({ target: this })); },
      getAttribute: (a) => attrs[a] ?? null, focus() {},
    };
  };
  const $ = (id) => (els[id] ||= el());
  $('mode').value = 'auto'; $('max-age').value = '42';
  for (const m of read(PAGES[lang]).matchAll(/data-example="([^"]*)"/g)) chips.push(el({ 'data-example': m[1] }));
  class FixedDate extends Date {
    constructor(...a) { if (a.length) super(...a); else super(FixedDate.now()); }
    static now() { return Date.parse(now); }
  }
  const window = { YorozuScreen: { detailsSummary() {} }, yzUsed() { used++; } };
  const ctx = vm.createContext({
    window, console, Date: FixedDate, setTimeout: () => 0, clearTimeout() {},
    document: { documentElement: { lang }, getElementById: $, querySelectorAll: () => chips, addEventListener(t, f) { docOn[t] = f; } },
    location: { hash, href: 'https://example.test/' }, history: { replaceState: (a, b, u) => urls.push(u) },
    navigator: { clipboard: { writeText: (t) => { copied.push(t); return Promise.resolve(); } } },
    localStorage: { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v; } },
  });
  vm.runInContext(read('calc.js'), ctx);
  if (!window.Calc) window.Calc = ctx.Calc;
  vm.runInContext(read('main.js'), ctx);
  return { $, chips, store, copied, urls, used: () => used, out: () => $('result').innerHTML, live: () => $('result').ariaLive,
    type(v) { $('value').value = v; $('value').fire('input'); } };
}

for (const lang of ['ja', 'en']) {
  test(`${lang}: 開いた時点で例の行と結果が見え、欄の値・保存・リンク・コピー・使った数に例は入らない`, () => {
    const placeholder = read(PAGES[lang]).match(/id="value"[^>]*placeholder="([^"]*)"/)[1];
    assert.ok(placeholder.endsWith(EXAMPLE), placeholder);
    const p = open(lang);
    assert.ok(p.out().includes(MARK[lang]));
    assert.ok(p.out().includes('pwdLastSet'));
    assert.ok(p.out().includes(UTC));
    assert.match(p.out(), /class="notice"/);
    assert.equal(p.live(), 'off');
    assert.doesNotMatch(p.out(), /<button/);
    p.$('tz').value = 'UTC'; p.$('tz').fire('change');
    assert.deepEqual([p.$('value').value, p.copied, p.urls, p.used(), p.store], ['', [], [], 0, { filetime_tz: '"UTC"' }]);
  });

  test(`${lang}: 例の結果は、同じ行を貼った時の結果と、印とボタンのほかは同じ`, () => {
    const p = open(lang), ex = p.out();
    p.type(EXAMPLE);
    assert.equal(ex.replace(MARK[lang], ''), p.out().replace(/<p class="actions">.*?<\/p>| <button .*?<\/button>/g, ''));
  });

  test(`${lang}: 自分の値を貼るとすぐ替わり、空に戻すと例に戻る`, () => {
    const p = open(lang), ex = p.out();
    p.type('134000000000000000');
    assert.ok(!p.out().includes(MARK[lang]) && !p.out().includes(UTC));
    assert.ok(p.out().includes('2025-08-18 14:13:20'));
    assert.equal(p.live(), 'polite');
    assert.match(p.out(), /<button [^>]*id="share"/);
    assert.match(p.out(), /<button [^>]*class="copy"/);
    assert.equal(p.used(), 1);
    p.type(' ');
    assert.equal(p.out(), ex);
    p.type('abc');
    assert.match(p.out(), /class="error"/);
    p.type('');
    assert.equal(p.out(), ex);
  });

  test(`${lang}: 種類・属性を選んでいても、空の間の例は変わらない。共有リンクと例のボタンは本人の値として出る`, () => {
    const p = open(lang), ex = p.out();
    p.$('mode').value = 'unix'; p.$('mode').fire('change');
    p.$('attr').value = 'accountExpires'; p.$('attr').fire('change');
    assert.equal(p.out(), ex);
    p.chips[0].fire('click');
    assert.equal(p.$('value').value, 'pwdLastSet : 134347122000000000');
    assert.ok(!p.out().includes(MARK[lang]));
    assert.ok(!open(lang, { hash: '#v=134000000000000000&a=pwdLastSet' }).out().includes(MARK[lang]));
  });

  test(`${lang}: 今日がいつでも例が出る（今からの日数だけが変わる）`, () => {
    for (const now of ['2026-09-01T00:00:00Z', '2027-02-28T15:00:00Z', '2040-01-01T00:00:00Z']) {
      const h = open(lang, { now }).out();
      assert.ok(h.includes(MARK[lang]) && h.includes(UTC), now);
    }
    assert.notEqual(open(lang).out(), open(lang, { now: '2040-01-01T00:00:00Z' }).out());
  });
}
