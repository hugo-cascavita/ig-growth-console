// Placeholder until the peers screen is built (docs/SCREENS.md). Replace the body of render().
(function (OPS) {
  'use strict';

  (OPS.screens = OPS.screens || {}).peers = {
    render: function (root, ctx) {
      ctx.ui.append(root, [ctx.ui.h('h1', null, ctx.t('nav.peers')), ctx.ui.loadingBlock()]);
    },
  };
})(window.OPS);
