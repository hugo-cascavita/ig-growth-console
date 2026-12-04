// Placeholder until the results screen is built (docs/SCREENS.md). Replace the body of render().
(function (OPS) {
  'use strict';

  (OPS.screens = OPS.screens || {}).results = {
    render: function (root, ctx) {
      ctx.ui.append(root, [ctx.ui.h('h1', null, ctx.t('nav.results')), ctx.ui.loadingBlock()]);
    },
  };
})(window.OPS);
