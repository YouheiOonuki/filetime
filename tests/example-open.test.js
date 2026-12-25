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

function open(lang, { now = '2026-12-22T00:00:00Z', hash = '', options = [] } = {}) {
  const els = {}, docOn = {}, winOn = {}, store = {}, copied = [], urls = [], chips = [];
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
  $('mode').value = 'auto'; $('attr').options = options; $('max-age').value = '42';
  for (const m of read(PAGES[lang]).matchAll(/data-example="([^"]*)"/g)) chips.push(el({ 'data-example': m[1] }));
  class FixedDate extends Date {
    constructor(...a) { if (a.length) super(...a); else super(FixedDate.now()); }
    static now() { return Date.parse(now); }
  }
  const window = { YorozuScreen: { detailsSummary() {} }, yzUsed() { used++; }, addEventListener(t, f) { winOn[t] = f; } };
  const location = { hash, href: 'https://example.test/' };
  const ctx = vm.createContext({
    window, console, Date: FixedDate, setTimeout: () => 0, clearTimeout() {},
    document: { documentElement: { lang }, getElementById: $, querySelectorAll: () => chips, addEventListener(t, f) { docOn[t] = f; } },
    location, history: { replaceState: (a, b, u) => urls.push(u) },
    navigator: { clipboard: { writeText: (t) => { copied.push(t); return Promise.resolve(); } } },
    localStorage: { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v; } },
  });
  vm.runInContext(read('calc.js'), ctx);
  if (!window.Calc) window.Calc = ctx.Calc;
  vm.runInContext(read('main.js'), ctx);
  return { $, chips, store, copied, urls, used: () => used, out: () => $('result').innerHTML, more: () => $('more').innerHTML, err: () => ($('value-err').hidden ? '' : $('value-err').textContent), live: () => $('result').ariaLive,
    paste(h) { location.hash = h; winOn.hashchange?.({}); },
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
    assert.deepEqual((p.out() + p.more()).match(/<button[^>]*>/g), ['<button type="button" class="btn-primary" disabled>']);   // 押せるボタンは無い
    assert.doesNotMatch(p.out(), /data-copy/);
    p.$('tz').value = 'UTC'; p.$('tz').fire('change');
    assert.deepEqual([p.$('value').value, p.copied, p.urls, p.used(), p.store], ['', [], [], 0, { filetime_tz: '"UTC"' }]);
  });

  test(`${lang}: 例の結果は、同じ行を貼った時の結果と、印とボタンのほかは同じ`, () => {
    const p = open(lang), ex = p.out();
    p.type(EXAMPLE);
    const bare = (h) => h.replace(MARK[lang], '').replace(/<button .*?<\/button>/g, '');
    assert.equal(bare(ex), bare(p.out()));
  });

  test(`${lang}: 自分の値を貼るとすぐ替わり、空に戻すと例に戻る`, () => {
    const p = open(lang), ex = p.out();
    p.type('134000000000000000');
    assert.ok(!p.out().includes(MARK[lang]) && !p.out().includes(UTC));
    assert.ok(p.out().includes('2025-08-18 14:13:20'));
    assert.equal(p.live(), 'polite');
    assert.match(p.more(), /<button [^>]*id="share"/);
    assert.match(p.out(), /<button [^>]*class="v3-copy"/);
    assert.equal(p.used(), 1);
    p.type(' ');
    assert.equal(p.out(), ex);
    p.type('abc');
    assert.ok(p.err());
    assert.doesNotMatch(p.out(), /data-copy|example-mark/);
    p.type('');
    assert.equal(p.out(), ex);
    assert.equal(p.err(), '');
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

// 面の頭の 1 行（Q-2598）: 日時は選んだタイムゾーンで秒まで、無期限・0・期間は語で。主のボタンは見えている 1 行を写す
const text = (h) => h.match(/class="v3-range is-fit"[^>]*>(.*?)<\/p>/)[1].replace(/<[^>]+>/g, '').trim();
const LEAD = [
  ['pwdLastSet : 134347122000000000', '2026年9月24日 17:30:00', 'September 24, 2026 04:30:00'],
  ['accountExpires : 9223372036854775807', '無期限', 'Never expires'],
  ['accountExpires : 0', '無期限', 'Never expires'],
  ['pwdLastSet : 0', '次回ログオン時に変更', 'Must change at next logon'],
  ['pwdLastSet : -1', '変更は不要', 'No change required'],
  ['lockoutTime : 0', 'ロックアウトなし', 'Not locked out'],
  ['lastLogon : 0', '記録なし', 'No record'],
  ['0', '未設定（0）', 'Not set (0)'],
  ['msDS-UserPasswordExpiryTimeComputed : 0', '要変更か未設定', 'Must change or not set'],
  ['msDS-UserPasswordExpiryTimeComputed : 9223372036854775807', '無期限', 'Never expires'],
  ['9223372036854775807', '最大値', 'Maximum value'],
  ['maxPwdAge : -9223372036854775808', '無期限', 'Unlimited'],
  ['-9223372036854775808', '最小値', 'Minimum value'],
  ['lockoutDuration : 0', 'なし（0）', 'None (0)'],
  ['maxPwdAge : -36288000000000', '42 日', '42 days'],
  ['lockoutDuration : -18000000000', '30 分', '30 minutes'],
  ['lockoutDuration : -936000000000', '1 日 2 時間', '1 day 2 hours'],
  ['1790238600', '2026年9月24日 17:30:00', 'September 24, 2026 04:30:00'],
];
for (const [i, lang] of ['ja', 'en'].entries()) {
  test(`${lang}: 頭の 1 行（日時・無期限・0・期間）と、主のボタンが写す字`, () => {
    const p = open(lang);
    for (const row of LEAD) {
      p.type(row[0]);
      assert.equal(text(p.out()), row[i + 1], row[0]);
      const copy = p.out().match(/class="btn-primary" data-copy="([^"]*)"/)[1];
      assert.ok(copy.startsWith(row[i + 1]), copy);
      assert.equal((p.out().match(/btn-primary/g) || []).length, 1);
    }
    p.type('<img src=x> : 134347122000000000');
    assert.doesNotMatch(p.out() + p.more(), /<img/);
  });

  test(`${lang}: 表が答えになる画面の形: 欄 → 面 → 下の部品の順、皮は style.css の後`, () => {
    const h = read(PAGES[lang]);
    const at = ['<main class="v3-table">', '<h1>', 'id="value"', 'id="attr"', 'id="result"', 'id="more"', 'id="opt-mode"', 'id="opt-tz"', 'id="opt-bulk"', 'guide.html"', '</main>'].map((s) => h.indexOf(s, h.indexOf('<main')));
    assert.ok(at.every((n) => n > 0), String(at));
    assert.deepEqual([...at].sort((a, b) => a - b), at);
    assert.ok(h.indexOf('skin-v3.css') > h.indexOf('style.css"'));
    assert.doesNotMatch(h, /app-header|app-main|app-footer|class="card/);
  });
}

for (const lang of ['ja', 'en']) {
  test(`${lang}: 数値の種類を選んで作った共有リンクは、開いた側でも同じ答え`, () => {
    for (const [mode, v] of [['dotnet', '638000000000000000'], ['filetime', '1000000'], ['unix', '134347122000000000'.slice(0, 12)], ['unixms', '1790238600'], ['auto', '134347122000000000']]) {
      const p = open(lang);
      p.$('mode').value = mode; p.type(v);
      p.$('share').fire('click');
      const q = open(lang, { hash: p.urls[0].slice(p.urls[0].indexOf('#')) });
      assert.equal(q.out(), p.out(), mode);
      assert.equal(q.$('mode').value, mode);
    }
  });

  test(`${lang}: 行に属性名があれば、選んだままの属性より優先する。名前の無い値・知らない名前には選んだ属性`, () => {
    const p = open(lang), lead = () => text(p.out());
    p.$('attr').value = 'pwdLastSet';
    p.type('accountExpires: 0');
    assert.equal(lead(), LEAD[2][lang === 'ja' ? 1 : 2]);
    p.type('0');
    assert.equal(lead(), LEAD[3][lang === 'ja' ? 1 : 2]);
    p.type('foo: 0');
    assert.equal(lead(), LEAD[3][lang === 'ja' ? 1 : 2]);
  });
}

for (const lang of ['ja', 'en']) {
  test(`${lang}: 開いたまま #v= を貼り替えると、そのリンクを新しく開いた時と同じになる。ほかの # では替えない`, () => {
    const links = ['#v=134347122000000000&a=pwdLastSet', '#v=638000000000000000&m=dotnet', '#v=0&a=accountExpires', '#v=1790238600', '#v=5&a=foo', '#v=abc'];
    const state = (p) => ['value', 'attr', 'mode', 'msg'].map((k) => p.$(k).value + '|' + p.$(k).textContent).concat(p.out(), p.more(), p.err());
    const options = [{ value: '' }, { value: 'pwdLastSet' }, { value: 'accountExpires' }];
    const fresh = (hash) => open(lang, { hash, options });
    for (const from of ['', ...links]) for (const to of links) {
      const p = fresh(from);
      p.paste(to);
      assert.deepEqual(state(p), state(fresh(to)), from + ' → ' + to);
    }
    const p = fresh(links[1]), s = state(p);
    p.paste('#about-tool');
    assert.deepEqual(state(p), s);
  });
}
