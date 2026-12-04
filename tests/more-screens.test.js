const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { ROOT, kit } = require('./helpers.js');

const screen = (name) => require(path.join(ROOT, 'js', 'screens', name + '.js'));
const playbook = screen('playbook');
const peers = screen('peers');
const hashtags = screen('hashtags');
const comments = screen('comments');
const analysis = require('../js/core/analysis.js');

const DAY = 86400000;
const plain = (content) => content.map((c) => c.text).join('');

test('playbook: both kit files parse into headings, paragraphs, lists and a table, with no Markdown left over', () => {
  for (const lang of ['es', 'en']) {
    const blocks = playbook.parse(kit.playbook[lang]);
    assert.equal(blocks[0].type, 'h');
    assert.equal(blocks[0].level, 1);
    const types = new Set(blocks.map((b) => b.type));
    for (const t of ['h', 'p', 'ol', 'ul', 'table']) assert.ok(types.has(t), lang + ' has ' + t);
    const table = blocks.find((b) => b.type === 'table');
    assert.equal(table.head.length, 2);
    assert.equal(table.rows.length, 6);
    const texts = [];
    blocks.forEach((b) => {
      if (b.content) texts.push(plain(b.content));
      (b.items || []).forEach((i) => texts.push(plain(i)));
      if (b.head) [b.head, ...b.rows].forEach((r) => r.forEach((c) => texts.push(plain(c))));
    });
    for (const t of texts) assert.doesNotMatch(t, /\*\*|^#|^\||^\d+\. |^- /, lang + ': ' + t);
    assert.ok(blocks.some((b) => b.items && b.items.some((i) => i.some((c) => c.bold))), 'bold survives inside list items');
  }
});

test('playbook: inline only knows **bold**; HTML and links stay literal text', () => {
  assert.deepEqual(playbook.inline('a **b** c'), [{ bold: false, text: 'a ' }, { bold: true, text: 'b' }, { bold: false, text: ' c' }]);
  const blocks = playbook.parse('<img src=x onerror=alert(1)> [x](javascript:alert(1))');
  assert.deepEqual(blocks, [{ type: 'p', content: [{ bold: false, text: '<img src=x onerror=alert(1)> [x](javascript:alert(1))' }] }]);
  const lines = playbook.parse('one\ntwo\n\n- a\n- b\n1. c');
  assert.deepEqual(lines.map((b) => b.type), ['p', 'ul', 'ol']);
  assert.equal(plain(lines[0].content), 'one two');
});

test('peers: usernames are cleaned from @handles and profile links; anything else is refused', () => {
  assert.equal(peers.normalizeHandle('@Club.Padel_1'), 'club.padel_1');
  assert.equal(peers.normalizeHandle(' https://www.instagram.com/padelx.us/?hl=es '), 'padelx.us');
  assert.equal(peers.normalizeHandle('instagram.com/reservepadel'), 'reservepadel');
  for (const bad of ['', '@', 'two words', 'a){media}', '.dot', 'dot.', 'a..b', 'x'.repeat(31), 'https://evil.example/x']) {
    assert.equal(peers.normalizeHandle(bad), null, bad);
  }
});

test('peers: best posts are the top 3 by likes + comments from the last 30 days (analysis.summarizeAccount)', () => {
  const now = Date.UTC(2026, 11, 4);
  const p = (id, likes, comments, daysAgo) => ({ id, like_count: likes, comments_count: comments, timestamp: new Date(now - daysAgo * DAY).toISOString() });
  const media = [p('old', 999, 0, 40), p('a', 10, 1, 1), p('b', 50, 5, 2), p('c', 30, 0, 3), p('d', 5, 0, 4)];
  const top = (list) => analysis.summarizeAccount({ username: 'x' }, list, now, { sinceMs: now - 30 * DAY }).top;
  assert.deepEqual(top(media).map((m) => m.id), ['b', 'c', 'a']);
  assert.equal(top(media)[0].like_count, 50, 'raw fields stay for the post card');
  assert.deepEqual(top([]), []);
});

test('hashtags: tags lose # and capitals; spaces and symbols are refused', () => {
  assert.equal(hashtags.cleanTag(' #Padel '), 'padel');
  assert.equal(hashtags.cleanTag('##pádelmiami'), 'pádelmiami');
  for (const bad of ['', '#', 'padel miami', 'padel!', '<b>']) assert.equal(hashtags.cleanTag(bad), null, bad);
});

test('comments: a reply can be posted only when it has text and no {{ left', () => {
  assert.equal(comments.replyState(''), 'empty');
  assert.equal(comments.replyState('   '), 'empty');
  assert.equal(comments.replyState('El precio es {{PRICE}}'), 'placeholder');
  assert.equal(comments.replyState('typed {{ by hand'), 'placeholder');
  assert.equal(comments.replyState('¡Gracias!'), 'ok');
});

// Reply and peer error mapping lives in api.errorKey(); see tests/api.test.js.
