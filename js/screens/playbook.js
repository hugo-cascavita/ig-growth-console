// Playbook (#/playbook): her weekly routine from content-kit/playbook/PLAYBOOK.<lang>.md, built as
// DOM nodes. The parser knows exactly what those two files use: #, ## and ### headings,
// paragraphs, "1." and "-" lists, pipe tables and **bold**. Anything else stays literal text.
(function (root, factory) {
  var screen = factory();
  if (typeof module === 'object' && module.exports) module.exports = screen;
  else (root.OPS.screens = root.OPS.screens || {}).playbook = screen;
})(typeof self !== 'undefined' ? self : globalThis, function () {
  'use strict';

  // 'a **b** c' -> [{bold: false, text: 'a '}, {bold: true, text: 'b'}, {bold: false, text: ' c'}]
  function inline(text) {
    var out = [];
    var re = /\*\*([^*]+)\*\*/g;
    var last = 0;
    var m;
    while ((m = re.exec(text))) {
      if (m.index > last) out.push({ bold: false, text: text.slice(last, m.index) });
      out.push({ bold: true, text: m[1] });
      last = re.lastIndex;
    }
    if (last < text.length) out.push({ bold: false, text: text.slice(last) });
    return out;
  }

  function cells(line) {
    return line.replace(/^\|/, '').replace(/\|$/, '').split('|').map(function (c) { return inline(c.trim()); });
  }

  // Markdown -> [{type: 'h', level, content} | {type: 'p', content} | {type: 'ol'|'ul', items: [content]}
  //              | {type: 'table', head: [content], rows: [[content]]}], content = inline() output.
  function parse(md) {
    var blocks = [];
    var cur = null;
    var para = null;
    function endPara() {
      if (para) blocks.push({ type: 'p', content: inline(para.join(' ')) });
      para = null;
    }
    String(md || '').replace(/\r\n?/g, '\n').split('\n').forEach(function (raw) {
      var line = raw.trim();
      var m;
      if (!line) { endPara(); cur = null; return; }
      if ((m = /^(#{1,3})\s+(.+)$/.exec(line))) {
        endPara();
        cur = null;
        blocks.push({ type: 'h', level: m[1].length, content: inline(m[2]) });
        return;
      }
      var list = (m = /^\d+\.\s+(.+)$/.exec(line)) ? 'ol' : (m = /^[-*]\s+(.+)$/.exec(line)) ? 'ul' : null;
      if (list) {
        endPara();
        if (!cur || cur.type !== list) blocks.push(cur = { type: list, items: [] });
        cur.items.push(inline(m[1]));
        return;
      }
      if (/^\|.*\|$/.test(line)) {
        endPara();
        if (/^\|[\s:|-]+\|$/.test(line)) return;
        if (!cur || cur.type !== 'table') blocks.push(cur = { type: 'table', head: cells(line), rows: [] });
        else cur.rows.push(cells(line));
        return;
      }
      cur = null;
      (para = para || []).push(line);
    });
    endPara();
    return blocks;
  }

  function nodes(h, content) {
    return content.map(function (c) { return c.bold ? h('strong', null, c.text) : c.text; });
  }

  function blockNode(h, b) {
    if (b.type === 'h') return h(b.level === 3 ? 'h3' : 'h2', null, nodes(h, b.content));
    if (b.type === 'p') return h('p', null, nodes(h, b.content));
    if (b.type === 'table') {
      return h('div', { class: 'pb-table-wrap' }, h('table', { class: 'pb-table' },
        h('thead', null, h('tr', null, b.head.map(function (c) { return h('th', { scope: 'col' }, nodes(h, c)); }))),
        h('tbody', null, b.rows.map(function (r) { return h('tr', null, r.map(function (c) { return h('td', null, nodes(h, c)); })); }))));
    }
    return h(b.type, { class: 'pb-list' }, b.items.map(function (item) { return h('li', null, nodes(h, item)); }));
  }

  function render(root, ctx) {
    var ui = ctx.ui;
    var h = ui.h;
    var blocks = parse(ctx.pick(ctx.kit.playbook));
    var title = blocks[0] && blocks[0].type === 'h' && blocks[0].level === 1 ? blocks.shift() : null;
    var intro = [];
    while (blocks.length && blocks[0].type !== 'h') intro.push(blocks.shift());
    // Each "##" heading starts a card; "###" stays inside it.
    var sections = [];
    blocks.forEach(function (b) {
      if (b.type === 'h' && (b.level <= 2 || !sections.length)) sections.push({ head: b, body: [] });
      else sections[sections.length - 1].body.push(b);
    });
    ui.append(root, [
      h('div', { class: 'page-head' },
        h('a', { href: '#/more', class: 'quiet-link back-link' }, ui.icon('back'), ctx.t('nav.menu')),
        h('h1', null, title ? nodes(h, title.content) : ctx.t('nav.playbook')),
        intro.map(function (b) { return b.type === 'p' ? h('p', { class: 'page-sub' }, nodes(h, b.content)) : blockNode(h, b); }),
        h('div', { class: 'row' }, ui.button({ label: ctx.t('create.btn_print'), icon: 'print', variant: 'secondary', onClick: function () { window.print(); } }))),
      h('article', { class: 'stack pb-doc', testid: 'playbook' }, sections.map(function (s, i) {
        var id = 'pb-' + i;
        return h('section', { class: 'card stack pb-section', 'aria-labelledby': id },
          h('h2', { id: id }, nodes(h, s.head.content)),
          s.body.map(function (b) { return blockNode(h, b); }));
      })),
    ]);
  }

  // The routine does not depend on Instagram data, so incoming sections never redraw it.
  function onData() {}

  return { render: render, onData: onData, parse: parse, inline: inline };
});
