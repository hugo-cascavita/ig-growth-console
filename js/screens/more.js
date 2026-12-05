// Menú (#/more): the list of secondary screens. docs/design/SPEC.md section 10.1.
(function (OPS) {
  'use strict';

  var ROWS = [
    { href: '#/comments', key: 'nav.comments', icon: 'comment', badge: true },
    { href: '#/peers', key: 'nav.peers', icon: 'users' },
    { href: '#/hashtags', key: 'nav.hashtags', icon: 'hash' },
    { href: '#/report', key: 'nav.report', icon: 'report' },
    { href: '#/playbook', key: 'nav.playbook', icon: 'book' },
    { href: '#/start', key: 'nav.start_here', icon: 'help' },
    { href: '#/advanced', key: 'nav.advanced', icon: 'gear' },
  ];

  function render(root, ctx) {
    var ui = ctx.ui;
    var h = ui.h;
    var n = ctx.unanswered;
    ui.append(root, [
      h('div', { class: 'page-head' }, h('h1', null, ctx.t('nav.menu'))),
      h('ul', { class: 'row-list', testid: 'menu-list' }, ROWS.map(function (r) {
        return h('li', null, h('a', { href: r.href, class: 'row-link' },
          ui.icon(r.icon), h('span', { class: 'row-link-label' }, ctx.t(r.key)),
          r.badge && n ? h('span', { class: 'badge row-link-badge' }, ctx.t('comments.unanswered_count', { N: n })) : null,
          ui.icon('chev', 'chev')));
      })),
      h('footer', { class: 'footer-note' }, h('p', null, ctx.t('app.footer_privacy')), h('p', null, ctx.t('app.footer_brand'))),
    ]);
  }

  (OPS.screens = OPS.screens || {}).more = { render: render };
})(window.OPS);
