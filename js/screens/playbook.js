// Placeholder until the playbook screen is built (docs/SCREENS.md). Replace the body of render().
(function (OPS) {
  'use strict';

  (OPS.screens = OPS.screens || {}).playbook = {
    render: function (root, ctx) {
      ctx.ui.append(root, [ctx.ui.h('h1', null, ctx.t('nav.playbook')), ctx.ui.loadingBlock()]);
    },
  };
})(window.OPS);
