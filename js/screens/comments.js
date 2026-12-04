// Placeholder until the comments screen is built (docs/SCREENS.md). Replace the body of render().
(function (OPS) {
  'use strict';

  (OPS.screens = OPS.screens || {}).comments = {
    render: function (root, ctx) {
      ctx.ui.append(root, [ctx.ui.h('h1', null, ctx.t('nav.comments')), ctx.ui.loadingBlock()]);
    },
  };
})(window.OPS);
