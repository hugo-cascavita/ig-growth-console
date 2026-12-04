// Placeholder until the report screen is built (docs/SCREENS.md). Replace the body of render().
(function (OPS) {
  'use strict';

  (OPS.screens = OPS.screens || {}).report = {
    render: function (root, ctx) {
      ctx.ui.append(root, [ctx.ui.h('h1', null, ctx.t('nav.report')), ctx.ui.loadingBlock()]);
    },
  };
})(window.OPS);
