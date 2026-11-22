'use strict';
// 型 A（yorozu-plans D976・Q-1192）: <main> の最初の段落は答えの文。今の最初の段落（「▶ …」のリンク）は字を変えずにその後ろ。
// title・description・h1 は変えない（このテストは見ない。字は行のまま）
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const firstP = html => {
  const main = html.slice(html.indexOf('<main'));
  return { main, text: main.match(/<p\b[^>]*>([\s\S]*?)<\/p>/)[1] };
};

const PAGES = [
  ['guide.html',
    'pwdLastSet や lastLogonTimestamp の 18 桁の数は、1601 年 1 月 1 日（UTC）からの 100 ナノ秒単位の数です。このツールに貼ると日時が出て、accountExpires の 0 と 9223372036854775807 は無期限、pwdLastSet の 0 は「次回ログオン時にパスワード変更が必要」と、属性名から意味を添えます。',
    '<a href="./">▶ FILETIME・LDAP タイムスタンプ変換を使う</a>'],
];

for (const [file, answer, link] of PAGES) {
  test(`型 A: ${file} の最初の段落は答えの文、リンクの段落はその後ろ`, () => {
    const { main, text } = firstP(read(file));
    assert.equal(text, answer);
    assert.ok(main.indexOf(link) > main.indexOf(answer));
  });
}
