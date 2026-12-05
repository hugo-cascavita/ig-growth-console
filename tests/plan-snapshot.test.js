// B4: a plan entry keeps its title, hook and link to the full script after its saved idea is
// removed; removing a saved idea the plan uses asks first. M11: planning it twice says so.
const test = require('node:test');
const assert = require('node:assert/strict');
const shell = require('./shell.js');
const { i18n } = require('./helpers.js');

const { all, byTestid, click, settle } = shell;
const EN = i18n('en');

// A saved idea for the first kit Reel whose own hook has text, with one alternate hook.
function savedIdea(app) {
  const OPS = app.window.OPS;
  const kit = app.window.OPS_KIT;
  const tpl = kit.reels[0];
  const hook = OPS.ideas.hooksOf(kit, tpl, 'reel')[0];
  assert.ok(hook, 'the kit offers an alternate hook for ' + tpl.id);
  return OPS.plan.createSavedIdea({
    idea: { id: tpl.id + ':' + hook.id, format: 'reel', pillar: tpl.pillar, templateKind: 'reel', templateId: tpl.id, hookId: hook.id, why: null },
    script: { lang: 'en', caption: 'Caption', hashtags: [] }, kitVersion: kit.version, now: Date.now(),
  });
}

function addToPlan(app, idea, date) {
  const entry = app.window.OPS.screens.create.shared.planEntryFor(app.ctx, idea, { date, time: '19:00' });
  app.ctx.plan.put(entry);
  return entry;
}

test('B4: the entry stores the template, hook, title, format, pillar and language of the idea', async () => {
  const app = shell.boot({ hash: '#/plan', only: 'plan' });
  await settle(120);
  const idea = savedIdea(app);
  app.ctx.saved.put(idea);
  const title = app.window.OPS.screens.create.shared.ideaTitle(app.ctx, idea);
  assert.ok(title, 'the idea has a title');
  const entry = addToPlan(app, idea, app.window.OPS.util.localDay(new Date()));
  assert.equal(entry.templateId, idea.templateId);
  assert.equal(entry.hookId, idea.hookId);
  assert.equal(entry.title, title);
  assert.equal(entry.lang, 'en');
  assert.equal(entry.format, 'reel');
  assert.equal(entry.pillar, idea.pillar);
  // storage keeps the snapshot.
  const storage = require('../js/core/storage.js');
  const d = storage.defaultData();
  d.plan = [entry];
  const kept = storage.sanitize(d).data.plan[0];
  assert.equal(kept.title, title);
  assert.equal(kept.hookId, idea.hookId);
  assert.equal(kept.lang, 'en');
});

test('B4: after the saved idea is removed the plan entry keeps its title and opens the full script', async () => {
  const app = shell.boot({ hash: '#/plan', only: 'plan' });
  await settle(120);
  const idea = savedIdea(app);
  app.ctx.saved.put(idea);
  const title = app.window.OPS.screens.create.shared.ideaTitle(app.ctx, idea);
  const entry = addToPlan(app, idea, app.window.OPS.util.localDay(new Date()));
  app.ctx.saved.remove(idea.id);
  app.ctx.rerender();
  await settle(5);
  const btn = all(app.main(), (n) => n.tagName === 'BUTTON' && n.dataset.entry === entry.id)[0];
  assert.ok(btn, 'the entry is on screen');
  assert.ok(btn.textContent.includes(title), 'it keeps the idea title: ' + btn.textContent);
  click(btn);
  const link = byTestid(app.document.body, 'entry-script')[0];
  assert.ok(link, 'the sheet still offers the full script');
  assert.equal(link.getAttribute('href'), '#/create/script/' + encodeURIComponent(idea.templateId + ':' + idea.hookId) + '?lang=en');
});

test('B4: removing a saved idea used in the plan asks first; Cancel keeps it', async () => {
  const app = shell.boot({ hash: '#/create/saved', only: 'create' });
  await settle(120);
  const idea = savedIdea(app);
  app.ctx.saved.put(idea);
  addToPlan(app, idea, app.window.OPS.util.localDay(new Date()));
  app.ctx.rerender();
  await settle(5);
  click(byTestid(app.main(), 'saved-remove')[0]);
  const dlg = byTestid(app.document.body, 'remove-idea-confirm');
  assert.equal(dlg.length, 1, 'a confirm opens');
  assert.ok(dlg[0].textContent.includes(EN.t('create.remove_idea_in_plan_confirm')));
  const cancel = all(dlg[0], (n) => n.tagName === 'BUTTON' && n.textContent === EN.t('common.cancel'))[0];
  click(cancel);
  await settle(5);
  assert.ok(app.ctx.saved.get(idea.id), 'Cancel keeps the idea');
  click(byTestid(app.main(), 'saved-remove')[0]);
  click(byTestid(app.document.body, 'confirm-ok')[0]);
  await settle(5);
  assert.equal(app.ctx.saved.get(idea.id), null, 'confirmed: removed');
  assert.equal(app.ctx.plan.list().length >= 1, true, 'the plan entry stays');
});

test('B4: an idea not in the plan is removed without a question', async () => {
  const app = shell.boot({ hash: '#/create/saved', only: 'create' });
  await settle(120);
  const idea = savedIdea(app);
  app.ctx.saved.put(idea);
  app.ctx.rerender();
  await settle(5);
  click(byTestid(app.main(), 'saved-remove')[0]);
  await settle(5);
  assert.equal(byTestid(app.document.body, 'remove-idea-confirm').length, 0);
  assert.equal(app.ctx.saved.get(idea.id), null);
});

test('M11: planning an idea that is already in the plan shows a notice with the date', async () => {
  const app = shell.boot({ hash: '#/create/saved', only: 'create' });
  await settle(120);
  const idea = savedIdea(app);
  app.ctx.saved.put(idea);
  const OPS = app.window.OPS;
  const day = OPS.util.addDays(OPS.util.localDay(new Date()), 2);
  assert.equal(OPS.screens.create.shared.alreadyPlannedNote(app.ctx, idea), null, 'not planned yet: no notice');
  addToPlan(app, idea, day);
  app.ctx.rerender();
  await settle(5);
  click(byTestid(app.main(), 'saved-plan')[0]);
  const sheet = byTestid(app.document.body, 'plan-sheet')[0];
  const date = app.ctx.date(OPS.util.parseLocalDay(day), { weekday: 'long', day: 'numeric', month: 'long' });
  assert.ok(sheet.textContent.includes(EN.t('create.already_in_plan_note', { DATE: date })), sheet.textContent);
});

test('M11: the add sheet names the day in the locale order; a month day says what its entries are', async () => {
  const app = shell.boot({ hash: '#/plan', only: 'plan' });
  await settle(120);
  const OPS = app.window.OPS;
  const idea = savedIdea(app);
  app.ctx.saved.put(idea);
  const today = OPS.util.localDay(new Date());
  addToPlan(app, idea, today);
  app.ctx.rerender();
  await settle(5);
  const add = byTestid(app.main(), 'day-add').find((b) => b.parentNode && b.parentNode.textContent.includes(app.ctx.date(OPS.util.parseLocalDay(today), { day: 'numeric' }))) || byTestid(app.main(), 'day-add')[0];
  click(add);
  const day = byTestid(app.document.body, 'add-sheet-day')[0];
  assert.ok(day, 'the sheet names the day');
  assert.match(day.textContent, /^[A-Z][a-z]+day, [A-Z][a-z]+ \d{1,2}$/, 'EN: "Friday, December 4": ' + day.textContent);

  app.window.location.hash = '#/plan/month';
  app.fire('hashchange');
  await settle(20);
  const cell = byTestid(app.main(), 'month-cell').find((b) => b.dataset.day === today);
  assert.ok(cell, 'today is in the month grid');
  const label = cell.getAttribute('aria-label');
  assert.match(label, /, \d+ posts?: /, label);
  assert.ok(label.split(': ').pop().split(', ').includes(EN.t('plan.status_planned')), label);
});

test('M11: filling a blank in the hook updates the tab title; empty fill-ins are marked to stay off the printout', async () => {
  const app = shell.boot({ hash: '#/create', only: 'create' });
  await settle(120);
  const kit = app.window.OPS_KIT;
  const tpl = kit.reels.concat(kit.posts || [], kit.carousels || []).find((x) => /\{\{\w+\}\}/.test(JSON.stringify(x.hook || '')));
  assert.ok(tpl, 'a kit hook carries a fill-in');
  const kind = kit.reels.includes(tpl) ? 'reel' : (kit.posts || []).includes(tpl) ? 'post' : 'carousel';
  app.window.location.hash = '#/create/script/' + encodeURIComponent(tpl.id + ':default') + '?lang=en';
  app.fire('hashchange');
  await settle(30);
  const chip = byTestid(app.main().querySelector('h1'), 'ph-chip')[0];
  assert.ok(chip, kind + ' ' + tpl.id + ': the hook shows a fill-in');
  const id = chip.dataset.ph;
  const input = byTestid(app.main(), 'fill-' + id)[0];
  const field = () => all(app.main(), (n) => String(n.className || '').split(' ').includes('fill-empty'));
  const before = field().length;
  assert.ok(before >= 1, 'an empty fill-in is marked');
  input.value = 'Zeta Court';
  (input.listeners.input || []).forEach((fn) => fn({}));
  assert.ok(app.document.title.includes('Zeta Court'), app.document.title);
  assert.equal(field().length, before - 1, 'filled: no longer marked');
});
