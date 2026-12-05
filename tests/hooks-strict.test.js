// M15 on the real kit: "Try another hook" and the default choice offer only hooks whose
// `templates` lists the template; no Story or carousel loses a frame or slide to a hook.
const test = require('node:test');
const assert = require('node:assert/strict');
const { kit, i18n } = require('./helpers.js');
const { hooksOf, templatesFor, rankIdeas } = require('../js/core/ideas.js');
const { assembleScript, toText, repeatsOwnHook } = require('../js/core/script.js');

const FORMATS = ['reel', 'carousel', 'post', 'story'];
const each = (fn) => FORMATS.forEach((f) => templatesFor(kit, f).forEach((t) => fn(f, t)));
const numbered = /^\s*\d+[.)]/m;

test('M15: every hook offered for a template lists that template, and none is unrestricted or out of rotation', () => {
  each((f, t) => {
    for (const h of hooksOf(kit, t, f)) {
      assert.ok(Array.isArray(h.templates) && h.templates.includes(t.id), h.id + ' offered on ' + t.id);
      assert.notEqual(h.in_rotation, false, h.id);
    }
  });
  // The ranked ideas (the default hook of each card) follow the same rule.
  const base = { lang: 'en', kit, analysis: null, peersTop: [], researchedTags: [], recentUse: [], monthPlan: [], basis: null, exclude: [], seed: 1, now: Date.UTC(2026, 11, 4) };
  for (const f of FORMATS) {
    for (const p of kit.pillars.pillars.map((x) => x.id)) {
      for (const idea of rankIdeas({ ...base, format: f, pillar: p })) {
        if (!idea.hookId) continue;
        const h = kit.hooks.find((x) => x.id === idea.hookId);
        assert.ok(h.templates.includes(idea.templateId), idea.id);
      }
    }
  }
});

test('M15: every template has at least two alternate hooks under the strict rule', () => {
  each((f, t) => assert.ok(hooksOf(kit, t, f).length >= 2, t.id + ' has ' + hooksOf(kit, t, f).length));
});

test('M15: with any offered hook no Story frame or carousel slide is lost; a hook never replaces a numbered step or a sticker frame', () => {
  for (const f of ['story', 'carousel']) {
    for (const t of templatesFor(kit, f)) {
      const parts = f === 'story' ? t.frames.map((x) => x.text) : t.slides.map((x) => x.headline);
      for (const h of [null].concat(hooksOf(kit, t, f))) {
        const s = assembleScript({ kind: f, template: t, hook: h, lang: 'en', kit });
        const got = f === 'story' ? s.frames.map((x) => x.text) : s.slides.map((x) => x.headline);
        assert.equal(got.length, parts.length, t.id);
        // Everything after the first frame or slide is untouched.
        assert.deepEqual(got.slice(1), parts.slice(1), t.id);
        if (!h) { assert.deepEqual(got[0], parts[0]); assert.equal(s.opening, undefined); continue; }
        if (got[0] === h.text) {
          // Replaced: only a cover (a carousel's cover slide, a Story frame with no sticker and no numbered step).
          if (f === 'carousel') assert.equal(t.slides[0].role, 'cover', t.id);
          else {
            const st = t.frames[0].sticker;
            assert.ok(!st || st.type === 'none', t.id + ' frame 1 has a sticker');
            assert.ok(!numbered.test(parts[0].en) && !numbered.test(parts[0].es), t.id + ' frame 1 is a numbered step');
          }
          assert.equal(s.opening, undefined);
        } else {
          // Kept: the hook is an opening line above it.
          assert.deepEqual(got[0], parts[0], t.id);
          assert.deepEqual(s.opening, h.text, t.id);
        }
      }
    }
  }
});

test('M15: "How to book in 4 steps" keeps step 1 with another hook; the hook shows as an opening line', () => {
  const t = templatesFor(kit, 'story').find((x) => x.id === 'story_reservar_3_pasos');
  assert.ok(t, 'the kit has story_reservar_3_pasos');
  const alt = hooksOf(kit, t, 'story');
  assert.ok(alt.length >= 1, 'it has an alternate hook');
  const s = assembleScript({ kind: 'story', template: t, hook: alt[0], lang: 'en', kit });
  assert.deepEqual(s.frames[0].text, t.frames[0].text, 'frame 1 keeps "Book in 4 steps" and step 1');
  assert.match(s.frames[0].text.en, /1\./);
  assert.deepEqual(s.opening, alt[0].text);
  const text = toText(s, i18n('en'));
  assert.ok(text.includes(t.frames[0].text.en), 'the copied script has step 1');
  assert.ok(text.indexOf(alt[0].text.en) < text.indexOf(t.frames[0].text.en), 'the hook comes before frame 1');
});

test('N1b: on story_reservar_3_pasos "Try another hook" never duplicates frame 1; back to its own hook there is no opening line', async () => {
  const shell = require('./shell.js');
  const app = shell.boot({ hash: '#/create', only: 'create' });
  await shell.settle(150);
  const OPS = app.window.OPS;
  const kit = app.window.OPS_KIT;
  const tpl = kit.stories.find((s) => s.id === 'story_reservar_3_pasos');
  const frame1 = tpl.frames[0].text.en;
  app.window.location.hash = '#/create/script/' + encodeURIComponent(tpl.id + ':default') + '?lang=en';
  app.fire('hashchange');
  await shell.settle(30);
  const cycle = OPS.screens.create.helpers.hookCycle(kit, 'story', tpl);
  assert.ok(cycle.length >= 2, 'there is an alternate hook');
  const norm = (s) => String(s).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  for (let i = 0; i <= cycle.length; i++) {
    const opening = shell.byTestid(app.main(), 'opening-line');
    const stories = shell.byTestid(app.main(), 'stories')[0];
    assert.ok(stories.textContent.includes('1. Download the app'), 'frame 1 keeps its step');
    if (i % cycle.length === 0) {
      assert.equal(opening.length, 0, 'own hook: the default presentation, no opening line');
    } else {
      assert.equal(opening.length, 1, 'an alternate hook is an opening line');
      const text = opening[0].textContent;
      assert.ok(![frame1].concat(frame1.split('\n')).some((l) => norm(text).endsWith(norm(l))), 'never a copy of frame 1: ' + text);
    }
    shell.click(shell.byTestid(app.main(), 'swap-hook')[0]);
    await shell.settle(10);
  }
});

test('N1b: a kit hook that repeats a template\'s own hook (or a line of it) is not a swap, and never becomes an opening line', () => {
  const tpl = kit.stories.find((s) => s.id === 'story_reservar_3_pasos');
  const firstLine = { en: tpl.frames[0].text.en.split('\n')[0], es: tpl.frames[0].text.es.split('\n')[0] };
  const copy = { id: 'hk_copy_test', text: firstLine };
  assert.equal(repeatsOwnHook('story', tpl, copy), true);
  const s = assembleScript({ kind: 'story', template: tpl, hook: copy, lang: 'en', kit, ctx: {} });
  assert.equal(s.opening, undefined);
  assert.equal(s.hookId, null);
  assert.deepEqual(s.frames[0].text, tpl.frames[0].text);
  for (const h of hooksOf(kit, tpl, 'story')) assert.equal(repeatsOwnHook('story', tpl, h), false, h.id);
});
