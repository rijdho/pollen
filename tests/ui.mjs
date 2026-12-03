// Drives the real interface in a real browser. Not part of `npm test`, because
// it needs both a server and a Chrome: start `npm run dev`, then
//
//   npm i puppeteer --no-save     # or set CHROME_PATH
//   npm run ui
//
// tests/live.mjs proves the server keeps its side of the contract. This proves
// the pages are wired to it: that a set can be saved, that a room opens, that a
// phone never receives the right answer, that the scoreboard fills, and that a
// recovery link hands the room to another device.
//
// Never click a control that opens confirm(): a modal dialog blocks the whole
// automation session and the run hangs with no output. "End and delete" is
// therefore done over the API at the end.

import puppeteer from 'puppeteer';
import { statSync, rmSync } from 'node:fs';
import { makePhotoPng, makeNoisePng } from './pngfixture.mjs';
import { LIMITS } from '../public/js/shared/limits.js?v=7';
import { LOCALES } from '../public/js/locales.js?v=7';

// Taken from the caps rather than written out, so the check keeps testing the
// longest thing the tool actually accepts if a cap ever moves.
const LIMITS_PROMPT = LIMITS.prompt.maxChars;
const LIMITS_OPTION = LIMITS.choice.maxOptionChars;
const LIMITS_QA = LIMITS.qa.maxChars;

const BASE = process.env.POLLEN_BASE || 'http://127.0.0.1:8788';
const out = [];
const ok = (label, cond, detail) => (console.log(`${cond ? 'ok  ' : 'FAIL'} ${label}${cond ? '' : ' :: ' + JSON.stringify(detail)}`), out.push(`${cond ? 'ok  ' : 'FAIL'} ${label}${cond ? '' : ' :: ' + JSON.stringify(detail)}`));

// Every run gets its own client address, from the documentation range, exactly
// as tests/live.mjs does and for the same reason: the creation throttle is real
// storage with a one-hour window, and wrangler dev labels every request with
// the same loopback address. Without this the suite quietly becomes unrunnable
// after thirty rooms in an hour, which is three or four runs, and reports it as
// a page that never loaded rather than as a 429.
//
// Local only. Cloudflare's edge refuses a request that carries its own
// cf-connecting-ip outright, which is also what stops the throttle being dodged
// by spoofing one in production.
const LOCAL = BASE.includes('127.0.0.1') || BASE.includes('localhost');
const RUN_ADDRESS = `2001:db8:${Math.floor(Math.random() * 0xffff).toString(16).padStart(4, '0')}:${Math.floor(Math.random() * 0xffff).toString(16).padStart(4, '0')}::1`;
const RUN_HEADERS = LOCAL ? { 'cf-connecting-ip': RUN_ADDRESS } : {};

async function api(path, { method = 'GET', body, key, who } = {}) {
  const headers = { ...RUN_HEADERS };
  if (body) headers['content-type'] = 'application/json';
  if (key) headers['x-pollen-key'] = key;
  if (who) headers['x-pollen-voter'] = who;
  const res = await fetch(BASE + path, { method, headers, body: body && JSON.stringify(body) });
  // The body, not only the status. A run died once on a room that would not
  // open and said `answered 429` with nothing to say whether that was the
  // creation throttle, and the next run passed: a failure that cannot be read
  // is a failure that has to be reproduced before it can be understood.
  if (!res.ok) {
    const said = await res.text().catch(() => '');
    throw new Error(`${method} ${path} answered ${res.status} ${said.slice(0, 200)}`);
  }
  return res.json();
}

// Every request either page makes, recorded from the first navigation, so a
// self-hosted copy can be shown to talk only to itself. Reasoning that the
// paths are relative is not the same as watching where they go.
const requested = [];
const sockets = [];

// WebSocket handshakes do not arrive as page 'request' events, so they need the
// devtools protocol. Without this the socket check was reading an empty list
// and passing on nothing.
async function watchSockets(target) {
  const cdp = await target.createCDPSession();
  await cdp.send('Network.enable');
  cdp.on('Network.webSocketCreated', ({ url }) => sockets.push(url));
}

const browser = await puppeteer.launch({ headless: 'new' });

/** Every page opened here carries the run's address, for the reason above. */
async function newPage(context = browser) {
  const pg = await context.newPage();
  if (LOCAL) await pg.setExtraHTTPHeaders(RUN_HEADERS);
  return pg;
}

const page = await newPage();
await page.setViewport({ width: 1280, height: 900 });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e.message)));
page.on('request', (r) => requested.push(r.url()));
await watchSockets(page);
page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
await page.waitForSelector('.card-lead .btn-brand', { timeout: 8000 });

// Build a set with all four question types, including a right answer.
const built = await page.evaluate(async () => {
  const type = (n, v) => { n.value = v; n.dispatchEvent(new Event('input', { bubbles: true })); };
  document.querySelector('.card-lead .btn-brand').click();
  await new Promise((r) => setTimeout(r, 200));
  const addButtons = [...document.querySelectorAll('.add-row .btn')];
  const labels = addButtons.map((b) => b.textContent);
  type(document.querySelector('.q-card input[type=text]'), 'Which year did it start?');
  const opts = document.querySelectorAll('.q-card .opt-row input[type=text]');
  type(opts[0], '1994'); type(opts[1], '2007');
  // Tick the second option as the right answer.
  document.querySelectorAll('.q-card .opt-row input[type=checkbox]')[1].click();
  addButtons.find((b) => b.textContent.includes('Audience')).click();
  await new Promise((r) => setTimeout(r, 150));
  type(document.querySelectorAll('.q-card')[1].querySelector('input[type=text]'), 'Anything to ask?');
  // Save the set to this device.
  const nameField = [...document.querySelectorAll('.input')].find((i) => i.placeholder && i.placeholder.match(/Name|Nombre|Name f/));
  type(nameField, 'Verification set');
  [...document.querySelectorAll('.card .btn')].find((b) => b.textContent.match(/^Save this set|Diesen Satz|Guardar este/))?.click();
  await new Promise((r) => setTimeout(r, 150));
  return {
    types: labels,
    saved: JSON.parse(localStorage.getItem('pollen.decks') || '[]').length,
    questions: document.querySelectorAll('.q-card').length,
  };
});
ok('every question type is offered', built.types.length === 5, built.types);

{
  // The two chrome controls, in the shape the rest of the family uses: a row of
  // language codes with aria-current on the active one, and one icon button
  // that flips the theme. They were native <select> menus, which was the only
  // place this tool did not look like its siblings.
  const chrome = await page.evaluate(async () => {
    const codes = [...document.querySelectorAll('.langs button')];
    const before = {
      codes: codes.map((b) => b.textContent),
      current: codes.filter((b) => b.getAttribute('aria-current') === 'true').map((b) => b.textContent),
      selects: document.querySelectorAll('.site-head select').length,
      iconButtons: document.querySelectorAll('.icon-btn').length,
    };
    const wasDark = document.documentElement.dataset.theme === 'dark'
      || (!document.documentElement.dataset.theme && matchMedia('(prefers-color-scheme: dark)').matches);
    document.querySelector('.icon-btn').click();
    await new Promise((r) => setTimeout(r, 150));
    before.themeFlipped = (document.documentElement.dataset.theme === 'dark') !== wasDark;
    document.querySelector('.icon-btn').click();
    await new Promise((r) => setTimeout(r, 150));
    return before;
  });
  // With one language the switch is not drawn at all; with more, it is a row
  // of codes with exactly one marked current.
  ok('the language switch is drawn only with a second language, and never as a dropdown',
    chrome.selects === 0 && (LOCALES.length > 1
      ? chrome.codes.join('') === LOCALES.join('').toUpperCase() && chrome.current.length === 1
      : chrome.codes.length === 0), chrome);
  ok('theme is one icon button that flips light and dark',
    chrome.iconButtons === 1 && chrome.themeFlipped, chrome);

  const radius = await page.evaluate(() => ({
    card: getComputedStyle(document.querySelector('.card')).borderRadius,
    control: getComputedStyle(document.querySelector('.btn')).borderRadius,
  }));
  ok('corners are the lowered radius, not the family default',
    radius.card === '8px' && radius.control === '4px', radius);
}

{
  // On a scratch question added for the purpose, then removed. Doing this to
  // question one wiped its right answer, because retype drops what the new
  // type has no meaning for, and every later check that needed a scoreboard
  // then failed: a test that corrupts the state it shares is worse than no
  // test.
  const retyped = await page.evaluate(async () => {
    [...document.querySelectorAll('.add-row .btn')][0].click();
    await new Promise((r) => setTimeout(r, 200));
    const cards = () => [...document.querySelectorAll('.q-card')];
    const scratch = cards()[cards().length - 1];
    const field = scratch.querySelector('input[type=text]');
    field.value = 'Scratch question';
    field.dispatchEvent(new Event('input', { bubbles: true }));
    const picker = scratch.querySelector('.q-type');
    picker.value = 'rank';
    picker.dispatchEvent(new Event('change', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 200));
    const after = cards()[cards().length - 1];
    return {
      prompt: after.querySelector('input[type=text]').value,
      type: after.querySelector('.q-type').value,
    };
  });
  ok('a question is not stuck as the type it was created with',
    retyped.type === 'rank', retyped);
  ok('and changing the type keeps the question already written',
    retyped.prompt === 'Scratch question', retyped);

  const order = await page.evaluate(async () => {
    const prompts = () => [...document.querySelectorAll('.q-card')]
      .map((c) => c.querySelector('input[type=text]').value);
    const arrows = (glyph) => [...document.querySelectorAll('.q-card .q-tools .btn')]
      .filter((b) => b.textContent === glyph);
    const out = {
      firstUpDisabled: arrows('↑')[0].disabled,
      lastDownDisabled: arrows('↓').pop().disabled,
      before: prompts(),
    };
    // Walk the scratch question to the top and back down again.
    const last = arrows('↑').length - 1;
    arrows('↑')[last].click();
    await new Promise((r) => setTimeout(r, 200));
    out.after = prompts();
    arrows('↓')[last - 1].click();
    await new Promise((r) => setTimeout(r, 200));
    out.restored = prompts();
    // And remove it, so the room that opens is the one the rest of the run
    // expects.
    [...document.querySelectorAll('.q-card')].pop()
      .querySelectorAll('.q-tools .btn')[2].click();
    await new Promise((r) => setTimeout(r, 200));
    out.remaining = document.querySelectorAll('.q-card').length;
    return out;
  });
  ok('questions can be reordered after they are all written',
    order.after[order.after.length - 2] === 'Scratch question'
    && order.restored[order.restored.length - 1] === 'Scratch question', order);
  ok('and the arrows are disabled at the ends rather than silently doing nothing',
    order.firstUpDisabled && order.lastDownDisabled, order);
  ok('the scratch question left no trace', order.remaining === 2, order.remaining);
}

ok('a set can be saved to the device', built.saved === 1, built);

await page.evaluate(async () => {
  [...document.querySelectorAll('.actions-end .btn')].pop().click();
  await new Promise((r) => setTimeout(r, 1200));
});
{
  // The tool's own creation limit is thirty rooms an hour per address, and this
  // suite opens four. Running it eight times in an hour exhausts it, and
  // without this the run died on a TypeError twenty lines later that said
  // nothing about why.
  const opened = await page.evaluate(() => ({
    path: location.pathname,
    message: document.querySelector('.status')?.textContent || null,
  }));
  if (!/^\/p\//.test(opened.path)) {
    console.log(`FAIL the room did not open :: ${JSON.stringify(opened)}`);
    console.log('\nIf that message is about too many rooms, this is the creation');
    console.log('throttle, not a defect. Wait for the window and run it again.');
    await browser.close();
    process.exit(1);
  }
}
const room = await page.evaluate(() => ({
  path: location.pathname,
  code: document.querySelector('.join-code')?.textContent,
  key: JSON.parse(localStorage.getItem('pollen.rooms'))[0].adminKey,
  hasAdder: !!document.querySelector('.adder'),
  hasRecovery: !!document.querySelector('.recovery'),
}));
ok('the room opened', /^\/p\/[A-Z0-9]{6}$/.test(room.path), room.path);
ok('the presenter can add a question mid-session', room.hasAdder);
ok('and reopen the room elsewhere', room.hasRecovery);

// Start the quiz question and answer it from a second page.
await page.evaluate(async () => {
  [...document.querySelectorAll('.controls .btn')].find((b) => b.textContent.match(/^Start|Starten|Empezar/)).click();
  await new Promise((r) => setTimeout(r, 400));
});

console.error('  -- opening the phone');
const phone = await newPage();
await phone.setViewport({ width: 420, height: 900 });
phone.on('pageerror', (e) => errors.push('phone: ' + String(e.message)));
phone.on('request', (r) => requested.push(r.url()));
await watchSockets(phone);
await phone.goto(`${BASE}/${room.code}`, { waitUntil: 'domcontentloaded' });
await phone.waitForSelector('.join-stage', { timeout: 8000 });
const phoneState = await phone.evaluate(async () => {
  await new Promise((r) => setTimeout(r, 600));
  return {
    nickOffered: !!document.querySelector('.nick-form'),
    leaksAnswer: document.body.innerHTML.includes('correct'),
    options: [...document.querySelectorAll('.choice')].map((c) => c.textContent),
  };
});
ok('a name is offered because the room can be scored', phoneState.nickOffered);
ok('and the right answer is nowhere in the phone page', !phoneState.leaksAnswer);

await phone.evaluate(async () => {
  const input = document.querySelector('.nick-form input');
  input.value = 'Ana';
  input.dispatchEvent(new Event('input', { bubbles: true }));
  document.querySelector('.nick-form button').click();
  await new Promise((r) => setTimeout(r, 500));
  document.querySelectorAll('.choice')[1].click();
  document.querySelector('.btn-block').click();
  await new Promise((r) => setTimeout(r, 600));
});

console.error('  -- reading the scoreboard');
const board = await page.evaluate(async () => {
  await new Promise((r) => setTimeout(r, 600));
  return {
    visible: !document.querySelector('.scores')?.hidden,
    rows: [...document.querySelectorAll('.score-row')].map((r) => r.textContent),
    revealButton: [...document.querySelectorAll('.controls .btn')].some((b) => b.textContent.match(/Show the answer|Antwort zeigen|Mostrar la respuesta/)),
  };
});
ok('the scoreboard appears on the projector', board.visible, board);
ok('with the player who chose a name', board.rows.some((r) => r.includes('Ana')), board.rows);
ok('and the presenter can reveal the answer', board.revealButton);

await page.evaluate(async () => {
  [...document.querySelectorAll('.controls .btn')].find((b) => b.textContent.match(/Show the answer|Antwort zeigen|Mostrar la respuesta/)).click();
  await new Promise((r) => setTimeout(r, 500));
});
const revealed = await page.evaluate(() => ({
  flagged: !!document.querySelector('.bar-row.is-right'),
  flagText: document.querySelector('.right-flag')?.textContent,
}));
ok('the right option is marked once revealed', revealed.flagged, revealed);

const phoneVerdict = await phone.evaluate(async () => {
  await new Promise((r) => setTimeout(r, 700));
  return document.querySelector('.verdict')?.textContent || null;
});
ok('and the phone is told how it did', phoneVerdict !== null, phoneVerdict);

// Audience questions.
await page.evaluate(async () => {
  [...document.querySelectorAll('.controls .btn')].find((b) => b.textContent.match(/^Next|Weiter|Siguiente/)).click();
  await new Promise((r) => setTimeout(r, 500));
});
console.error('  -- asking a question');
const asked = await phone.evaluate(async () => {
  await new Promise((r) => setTimeout(r, 700));
  const input = document.querySelector('input.input');
  input.value = 'How is this paid for?';
  input.dispatchEvent(new Event('input', { bubbles: true }));
  document.querySelector('.btn-block').click();
  await new Promise((r) => setTimeout(r, 700));
  return { list: document.querySelector('.qa-list')?.textContent, own: !!document.querySelector('.qa-own') };
});
ok('a phone can ask the room a question', typeof asked.list === 'string', asked);

console.error('  -- moderating it');
const moderated = await page.evaluate(async () => {
  await new Promise((r) => setTimeout(r, 500));
  const queue = [...document.querySelectorAll('.queue-item')];
  const texts = queue.map((q) => q.querySelector('.queue-text').textContent);
  queue[0]?.querySelector('.btn-brand')?.click();
  await new Promise((r) => setTimeout(r, 600));
  return { queued: texts, board: [...document.querySelectorAll('.qa-board-item')].map((i) => i.textContent) };
});
ok('an audience question waits for approval', moderated.queued.length === 1, moderated.queued);
ok('and reaches the projector once approved', moderated.board.length === 1, moderated.board);


{
  // The three chart kinds, driven through the presenter's own add-a-question
  // panel so the setting travels the whole way: form, server, and back out to
  // the projected screen.
  for (const [kind, selector] of [['Donut', '.donut-svg'], ['Dots', '.dots-grid']]) {
    const drawn = await page.evaluate(async (k, sel) => {
      const open = document.querySelector('.adder');
      open.open = true;
      await new Promise((r) => setTimeout(r, 150));
      [...open.querySelectorAll('.actions .btn')]
        .find((b) => /Multiple choice|Auswahlfrage|Opción múltiple/.test(b.textContent)).click();
      await new Promise((r) => setTimeout(r, 200));
      const type = (n, v) => { n.value = v; n.dispatchEvent(new Event('input', { bubbles: true })); };
      type(open.querySelector('input[type=text]'), 'Chart ' + k);
      const opts = open.querySelectorAll('.opt-row input[type=text]');
      type(opts[0], 'One'); type(opts[1], 'Two');
      const picker = [...open.querySelectorAll('select')]
        .find((sel2) => [...sel2.options].some((o) => o.textContent === k));
      picker.value = k.toLowerCase();
      picker.dispatchEvent(new Event('change', { bubbles: true }));
      await new Promise((r) => setTimeout(r, 120));
      [...open.querySelectorAll('.btn-lg')].pop().click();
      await new Promise((r) => setTimeout(r, 700));
      open.open = false;
      // Walk to it and put one answer in.
      for (let i = 0; i < 12; i += 1) {
        const next = [...document.querySelectorAll('.controls .btn')]
          .find((b) => /^Next|^Weiter|^Siguiente/.test(b.textContent));
        if (!next || next.disabled) break;
        next.click();
        await new Promise((r) => setTimeout(r, 220));
      }
      return document.querySelector('.stage-prompt')?.textContent;
    }, kind, selector);
    ok(`a question can be set to draw as ${kind.toLowerCase()}`, drawn === 'Chart ' + kind, drawn);
  }

  // Both need an answer before anything is drawn.
  const rendered = await page.evaluate(async () => {
    const room = location.pathname.split('/').pop();
    const voter = 'chartprobe01';
    const idx = Number(document.querySelector('.stage-step').textContent.match(/\d+/)[0]) - 1;
    await fetch(`/api/rooms/${room}/vote`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-pollen-voter': voter },
      body: JSON.stringify({ idx, value: [0] }),
    });
    await new Promise((r) => setTimeout(r, 800));
    return { dots: !!document.querySelector('.dots-grid .dot') };
  });
  ok('and dots are drawn one per answer', rendered.dots, rendered);
}

{
  // The join block is a quarter of the projected screen and stops earning it
  // after the first minute, so it collapses. Measured rather than eyeballed.
  const heights = await page.evaluate(async () => {
    const head = document.querySelector('.present-head');
    const before = head.getBoundingClientRect().height;
    head.querySelector('.join-toggle').click();
    await new Promise((r) => setTimeout(r, 200));
    const after = head.getBoundingClientRect().height;
    const codeStillShown = !!document.querySelector('.join-code-small');
    head.querySelector('.join-toggle').click();
    await new Promise((r) => setTimeout(r, 200));
    return { before, after, codeStillShown, restored: head.getBoundingClientRect().height };
  });
  ok('collapsing the join block gives the screen back',
    heights.after < heights.before / 2, heights);
  ok('and the code stays readable for whoever arrives late', heights.codeStillShown, heights);
  ok('and it opens again', Math.abs(heights.restored - heights.before) < 2, heights);

  // Full screen is refused without a gesture the browser recognises, so the
  // mode is checked by driving the attribute the button sets rather than by
  // pretending the request succeeded.
  const presenting = await page.evaluate(async () => {
    document.body.dataset.presenting = 'true';
    await new Promise((r) => setTimeout(r, 100));
    const hidden = (sel) => {
      const node = document.querySelector(sel);
      return !node || getComputedStyle(node).display === 'none';
    };
    const out = {
      headerHidden: hidden('.site-head'),
      footerHidden: hidden('.site-foot'),
      toolsHidden: hidden('.present-tools'),
      promptSize: parseFloat(getComputedStyle(document.querySelector('.stage-prompt')).fontSize),
    };
    document.body.dataset.presenting = 'false';
    await new Promise((r) => setTimeout(r, 100));
    out.promptSizeNormal = parseFloat(getComputedStyle(document.querySelector('.stage-prompt')).fontSize);
    return out;
  });
  ok('presenting mode hides this page\'s own chrome',
    presenting.headerHidden && presenting.footerHidden && presenting.toolsHidden, presenting);
  ok('and gives the question the space it frees',
    presenting.promptSize > presenting.promptSizeNormal, presenting);
  ok('there is a button for it',
    await page.evaluate(() => [...document.querySelectorAll('.controls .btn')]
      .some((b) => /Full screen|Vollbild|Pantalla completa/.test(b.textContent))));
}

// Ranking, ordered from a phone with the buttons rather than by dragging.
console.log('');
await page.evaluate(async () => {
  const open = document.querySelector('.adder');
  open.open = true;
  await new Promise((r) => setTimeout(r, 150));
  [...open.querySelectorAll('.actions .btn')].find((b) => b.textContent.match(/Ranking|Reihenfolge|Ordenar/)).click();
  await new Promise((r) => setTimeout(r, 200));
  const type = (n, v) => { n.value = v; n.dispatchEvent(new Event('input', { bubbles: true })); };
  type(open.querySelector('input[type=text]'), 'Order these');
  // Switching type carries the options already written, so the draft arrives
  // with however many the previous type had, not with a fixed three.
  while (open.querySelectorAll('.opt-row').length < 3) {
    [...open.querySelectorAll('.btn')].find((b) => b.textContent.match(/Add option|Antwort hinzu|Añadir opción/)).click();
    await new Promise((r) => setTimeout(r, 120));
  }
  const opts = open.querySelectorAll('.opt-row input[type=text]');
  type(opts[0], 'Cost'); type(opts[1], 'Speed'); type(opts[2], 'Quality');
  // Share the tally with the phones, which is off unless asked for.
  [...open.querySelectorAll('.check input')].pop().click();
  [...open.querySelectorAll('.btn-lg')].pop().click();
  await new Promise((r) => setTimeout(r, 600));
  const last = document.querySelectorAll('.controls .btn');
  // Walk to the question just added.
  for (let i = 0; i < 6; i += 1) {
    const next = [...last].find((b) => b.textContent.match(/^Next|Weiter|Siguiente/));
    if (!next || next.disabled) break;
    next.click();
    await new Promise((r) => setTimeout(r, 250));
  }
});
const ranking = await phone.evaluate(async () => {
  await new Promise((r) => setTimeout(r, 900));
  const items = [...document.querySelectorAll('.rank-item .rank-label')].map((n) => n.textContent);
  if (items.length === 0) return { items };
  // Move the last option to the top with its own button.
  const ups = [...document.querySelectorAll('.rank-item .rank-tools .btn')].filter((b) => b.textContent === '↑');
  ups[ups.length - 1].click();
  await new Promise((r) => setTimeout(r, 150));
  const after = [...document.querySelectorAll('.rank-item .rank-label')].map((n) => n.textContent);
  document.querySelector('.btn-block').click();
  await new Promise((r) => setTimeout(r, 900));
  return { items, after, results: document.querySelector('.phone-results')?.textContent || null };
});
// One press moves one place, which is the whole point of buttons over a drag.
ok('a phone can reorder a ranking with the buttons',
  ranking.items.length === 3
  && ranking.after[1] === ranking.items[2]
  && ranking.after[2] === ranking.items[1], ranking);
ok('and sees the tally when the question shares it',
  typeof ranking.results === 'string' && ranking.results.length > 0, ranking.results);

const rankBoard = await page.evaluate(async () => {
  await new Promise((r) => setTimeout(r, 600));
  return [...document.querySelectorAll('.rank-board-item')].map((i) => i.textContent);
});
ok('and the projector shows the average position', rankBoard.length === 3, rankBoard);

// A tally is worth reading when the question is over, which is exactly when the
// phone used to lose it: closing the answers replaced the whole panel with one
// line, so the numbers disappeared at the moment they stopped moving.
await page.evaluate(async () => {
  [...document.querySelectorAll('.controls .btn')]
    .find((b) => b.textContent.match(/^Stop answers|Antworten schlie|Cerrar respuestas/))
    .click();
  await new Promise((r) => setTimeout(r, 400));
});
const afterStop = await phone.evaluate(async () => {
  await new Promise((r) => setTimeout(r, 900));
  return {
    closed: !!document.querySelector('.join-stage .hint'),
    results: document.querySelector('.phone-results')?.textContent || null,
  };
});
ok('a closed question says so on the phone', afterStop.closed, afterStop);
ok('and still shows the tally to whoever answered it',
  typeof afterStop.results === 'string' && afterStop.results.length > 0, afterStop);
// Back open, so the room is in the state the checks after this one expect.
await page.evaluate(async () => {
  [...document.querySelectorAll('.controls .btn')]
    .find((b) => b.textContent.match(/^Reopen answers|Antworten wieder|Reabrir respuestas/))
    .click();
  await new Promise((r) => setTimeout(r, 400));
});

// The last option left open: the room writes an answer nobody listed, and it
// has to arrive on the projector as a bar like any other. The letter is the
// one thing it cannot carry, because a letter exists so that somebody can call
// out "B" and nothing can be called out that was not on the screen.
{
  const before = await api(`/api/rooms/${room.code}/state`, { key: room.key });
  await api(`/api/rooms/${room.code}/admin`, {
    method: 'POST', key: room.key,
    body: { action: 'add', payload: { question: { type: 'choice', prompt: 'How do you feel today?', options: ['Great', 'Fine'], open: true } } },
  });
  await api(`/api/rooms/${room.code}/admin`, {
    method: 'POST', key: room.key, body: { action: 'goto', payload: { idx: before.total } },
  });

  const written = await phone.evaluate(async () => {
    await new Promise((r) => setTimeout(r, 1000));
    const field = document.querySelector('.input-own');
    if (!field) return { field: false };
    field.value = 'Caffeinated';
    field.dispatchEvent(new Event('input', { bubbles: true }));
    document.querySelector('.join-stage .btn-block').click();
    await new Promise((r) => setTimeout(r, 1000));
    return { field: true, sent: !!document.querySelector('.sent') };
  });
  ok('a phone can write an answer of its own', written.field === true && written.sent === true, written);

  const board = await page.evaluate(async () => {
    await new Promise((r) => setTimeout(r, 800));
    return [...document.querySelectorAll('.bar-row')].map((row) => ({
      name: row.querySelector('.bar-name')?.textContent,
      key: row.querySelector('.bar-key')?.textContent,
      written: row.classList.contains('is-written'),
    }));
  });
  const mine = board.find((row) => row.name === 'Caffeinated');
  ok('it lands on the projector beside the options it was offered',
    !!mine && mine.written === true, board);
  ok('and carries no letter, because nobody could have called it out',
    !!mine && mine.key === '', board);
  ok('while the options written in advance keep theirs',
    board.filter((row) => !row.written).every((row) => row.key.length === 1), board);
}

// The scoreboard with a speed bonus on it. It shows two numbers only where a
// scored question had a clock: the points that order the board, and the number
// of right answers, which is what the room actually came to find out.
{
  const before = await api(`/api/rooms/${room.code}/state`, { key: room.key });
  await api(`/api/rooms/${room.code}/admin`, {
    method: 'POST', key: room.key,
    body: { action: 'add', payload: { question: { type: 'choice', prompt: 'Quick and right', options: ['1994', '2007'], correct: [1], seconds: 30 } } },
  });
  const restartText = 'Restart the timer';
  const untimed = await page.evaluate((text) => [...document.querySelectorAll('button')]
    .some((button) => button.textContent === text), restartText);
  await api(`/api/rooms/${room.code}/admin`, {
    method: 'POST', key: room.key, body: { action: 'goto', payload: { idx: before.total } },
  });
  // Before anybody answers: the options are on the screen, as bars at zero,
  // and the question with a clock has the button that starts it again.
  const empty = await page.evaluate(async (text) => {
    await new Promise((r) => setTimeout(r, 800));
    return {
      names: [...document.querySelectorAll('.stage .bar-row .bar-name')].map((n) => n.textContent),
      restart: [...document.querySelectorAll('button')].some((button) => button.textContent === text),
    };
  }, restartText);
  ok('a choice question lists its options before the first answer',
    empty.names.join('|') === '1994|2007', empty.names);
  ok('only a question with a countdown offers to restart its timer',
    empty.restart === true && untimed === false, { timed: empty.restart, untimed });
  // The edit panel, before anybody answers: the whole question, and saving a
  // new text puts it on the screen.
  const editing = async (newText) => page.evaluate(async (text, label) => {
    const panel = [...document.querySelectorAll('details.adder')]
      .find((d) => d.querySelector('summary')?.textContent === label);
    if (!panel) return null;
    const inputs = [...panel.querySelectorAll('input[type=text]')];
    const out = { texts: inputs.length, first: inputs[0]?.value };
    if (text) {
      inputs[0].value = text;
      inputs[0].dispatchEvent(new Event('input', { bubbles: true }));
      panel.querySelector('.btn-brand').click();
      await new Promise((r) => setTimeout(r, 800));
      out.shown = document.querySelector('.stage-prompt')?.textContent;
    }
    return out;
  }, newText, 'Edit this question');
  const whole = await editing('Quick, and right');
  ok('an unanswered question is edited whole, and the new text reaches the screen',
    whole?.texts === 3 && whole.first === 'Quick and right' && whole.shown === 'Quick, and right', whole);
  const answered = await phone.evaluate(async () => {
    await new Promise((r) => setTimeout(r, 1000));
    const options = [...document.querySelectorAll('.choices .choice')];
    if (options.length < 2) return false;
    options[1].click();
    document.querySelector('.join-stage .btn-block').click();
    await new Promise((r) => setTimeout(r, 1000));
    return !!document.querySelector('.sent');
  });
  ok('a phone answers the timed quiz question', answered === true);
  const textOnly = await editing('');
  ok('once it has an answer, only its text is offered for editing',
    textOnly?.texts === 1 && textOnly.first === 'Quick, and right', textOnly);

  const board = await page.evaluate(async () => {
    await new Promise((r) => setTimeout(r, 800));
    return [...document.querySelectorAll('.score-row')].map((row) => ({
      nick: row.querySelector('.score-nick')?.textContent,
      points: row.querySelector('.score-points')?.textContent,
      right: row.querySelector('.score-right')?.textContent || null,
    }));
  });
  const scorer = board.find((row) => row.right !== null);
  ok('the board shows points once a scored question had a clock',
    !!scorer && /\d{3}/.test(scorer.points), board);
  ok('and says how many were right beneath them',
    !!scorer && /\d+/.test(scorer.right), board);
}

// No page ever reads as a stringified nothing. DOM append() turns a null child
// into the word "null", and it reached a screen three times: twice on the
// presenter view and once on the home page, which this check was not looking at
// because it had been written for the two pages that happened to be open.
// EVERY view goes through it now, in the state a first-time visitor sees.
const fresh = await browser.createBrowserContext();
async function noStrayNothing(name, target) {
  const stray = await target.evaluate(() => {
    const text = document.body.innerText;
    return ['null', 'undefined', 'false', 'NaN', '[object Object]']
      .filter((word) => new RegExp('(^|\\s)' + word + '(\\s|$)').test(text));
  });
  ok(`no stringified nothing on ${name}`, stray.length === 0, stray);
}

await noStrayNothing('the projector', page);
await noStrayNothing('the phone', phone);

{
  // A device that has never opened a room and has saved nothing, which is the
  // state the home page got wrong.
  const visitor = await newPage(fresh);
  await visitor.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
  await visitor.waitForSelector('.card-lead .btn-brand', { timeout: 8000 });
  await noStrayNothing('the home page, on a device with nothing saved', visitor);

  await visitor.click('.card-lead .btn-brand');
  await visitor.waitForSelector('.q-card', { timeout: 8000 });
  await noStrayNothing('the editor', visitor);

  // And on the home page of a device that has opened a room, which is the other
  // branch of the same conditional.
  await noStrayNothing('the home page, on a device that has opened a room',
    await (async () => {
      const returning = await newPage();
      await returning.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
      await returning.waitForSelector('.card-lead .btn-brand', { timeout: 8000 });
      return returning;
    })());
}
await fresh.close();

// A payload, in a browser, on the screen it would be projected on. This is the
// only place that can prove the page renders it as characters rather than as an
// element: everything before it proves the server stores it faithfully, which
// is necessary and not sufficient.
console.log('');
{
  const PAYLOAD = '<img src=x onerror="window.__pwned = true">';
  const attacked = await api('/api/rooms', {
    method: 'POST',
    body: { questions: [{ type: 'cloud', prompt: PAYLOAD }] },
  });
  await api(`/api/rooms/${attacked.code}/admin`, {
    method: 'POST', key: attacked.adminKey,
    body: { action: 'goto', payload: { idx: 0 } },
  });
  await api(`/api/rooms/${attacked.code}/vote`, {
    method: 'POST', who: 'payload00000', body: { idx: 0, value: PAYLOAD.slice(0, 30) },
  });

  const victim = await newPage();
  const victimErrors = [];
  victim.on('pageerror', (e) => victimErrors.push(String(e.message)));
  await victim.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
  await victim.evaluate((c, k) => {
    localStorage.setItem('pollen.rooms', JSON.stringify([{ code: c, adminKey: k, expiresAt: Date.now() + 3600e3 }]));
  }, attacked.code, attacked.adminKey);
  await victim.goto(`${BASE}/p/${attacked.code}`, { waitUntil: 'domcontentloaded' });
  await victim.waitForSelector('.stage-prompt', { timeout: 8000 });

  const result = await victim.evaluate(async (payload) => {
    await new Promise((r) => setTimeout(r, 800));
    return {
      pwned: window.__pwned === true,
      // Only what this payload would have created. Counting every <script>
      // counted the page's own two and made this fail while proving nothing.
      injectedElements: document.querySelectorAll('img[src="x"], iframe, [onerror], [onload]').length,
      promptShowsCharacters: document.querySelector('.stage-prompt').textContent === payload,
      cloudWords: [...document.querySelectorAll('.cloud-svg text')].map((t) => t.textContent),
    };
  }, PAYLOAD);

  ok('a markup payload never runs on the projected screen', result.pwned === false, result);
  ok('and creates no element of its own', result.injectedElements === 0, result);
  ok('it is read out as the characters that were typed', result.promptShowsCharacters, result);
  ok('including inside the word cloud, which draws text into an SVG',
    result.cloudWords.length === 1 && result.cloudWords[0].includes('<img'), result.cloudWords);
  ok('and the page raised no error doing it', victimErrors.length === 0, victimErrors);

  const phoneVictim = await newPage();
  await phoneVictim.goto(`${BASE}/${attacked.code}`, { waitUntil: 'domcontentloaded' });
  await phoneVictim.waitForSelector('.join-stage', { timeout: 8000 });
  const onPhone = await phoneVictim.evaluate(async (payload) => {
    await new Promise((r) => setTimeout(r, 600));
    return {
      pwned: window.__pwned === true,
      injected: document.querySelectorAll('img[src="x"], iframe, [onerror], [onload]').length,
      shows: document.querySelector('.card-title')?.textContent === payload,
    };
  }, PAYLOAD);
  ok('nor on the phone', onPhone.pwned === false && onPhone.injected === 0, onPhone);
  ok('where it is also read out as characters', onPhone.shows, onPhone);

  await victim.close();
  await phoneVictim.close();
  await api(`/api/rooms/${attacked.code}/admin`, {
    method: 'POST', key: attacked.adminKey, body: { action: 'close' },
  });
}

{
  // The question a self-hoster actually has: does a clone end up using someone
  // else's Worker? Everything above ran against this origin, so every request
  // either page made should have stayed on it.
  const origin = new URL(BASE).origin;
  const elsewhere = [...new Set(requested)]
    .filter((url) => url.startsWith('http'))
    .filter((url) => new URL(url).origin !== origin);
  // Confirmatory, and worth being honest about: it was not possible to make
  // this go red by planting a defect, because three independent layers stop a
  // cross-origin call before it happens. Every URL in the code is relative;
  // connect-src 'self' forbids the connection; and the API sends no CORS
  // headers, so even with the policy loosened the browser refuses the reply.
  // Loosening the policy AND hardcoding the production host still only produced
  // "no connection". This check watches a real session and confirms what those
  // three already guarantee.
  ok('a running copy talks only to the origin that served it', elsewhere.length === 0, elsewhere);
  ok('and it made real requests, so this is not an empty check',
    requested.filter((u) => u.includes('/api/')).length > 10, requested.length);
  ok('including its WebSockets, which are the long-lived ones',
    sockets.length > 0 && sockets.every((u) => new URL(u).host === new URL(BASE).host),
    { opened: sockets.length, sample: sockets.slice(0, 2) });
}

// The recovery link: a second device, with nothing in its storage, claiming the
// room from the fragment alone.
console.log('');
const second = await newPage();
await second.goto(`${BASE}/p/${room.code}#k=${encodeURIComponent(room.key)}`, { waitUntil: 'domcontentloaded' });
await second.waitForSelector('.join-code, .status', { timeout: 8000 });
const recovered = await second.evaluate(async () => {
  await new Promise((r) => setTimeout(r, 700));
  return {
    code: document.querySelector('.join-code')?.textContent || null,
    controls: document.querySelectorAll('.controls .btn').length,
    hash: location.hash,
    path: location.pathname,
    storedCodes: JSON.parse(localStorage.getItem('pollen.rooms') || '[]').map((r) => r.code),
  };
});
ok('a recovery link opens the room on a device that had nothing',
  recovered.code === room.code && recovered.controls > 0, recovered);
ok('the key is claimed and taken out of the address bar',
  recovered.hash === '' && recovered.storedCodes.includes(room.code), recovered);

// An isolated context, because a second tab in the same browser shares local
// storage and would already be holding the key claimed above. That mistake
// made this check pass while proving nothing.
const strangerContext = await browser.createBrowserContext();
const stranger = await newPage(strangerContext);
await stranger.goto(`${BASE}/p/${room.code}`, { waitUntil: 'domcontentloaded' });
await stranger.waitForSelector('.status, .join-code', { timeout: 8000 });
const refused = await stranger.evaluate(async () => {
  await new Promise((r) => setTimeout(r, 500));
  return { controls: document.querySelectorAll('.controls .btn').length, message: document.querySelector('.status')?.textContent || null };
});
ok('and without it the presenter view is refused', refused.controls === 0, refused);
await strangerContext.close();

// The word cloud, taken away as a picture. Like the rescale in imagefile.js
// this needs a canvas, so Node cannot see any of it: if this block goes, the
// drawing goes untested wholesale. The file is caught at the blob rather than
// on disk, which also keeps the run from leaving downloads behind.
{
  const cloudRoom = await api('/api/rooms', {
    method: 'POST',
    body: { locale: 'en', questions: [{ type: 'cloud', prompt: 'One word for today' }] },
  });
  await api(`/api/rooms/${cloudRoom.code}/admin`, {
    method: 'POST', key: cloudRoom.adminKey, body: { action: 'goto', payload: { idx: 0 } },
  });
  // Uneven counts, so the picture has to carry more than one size.
  for (const [who, word] of [
    ['cloudvoter0001', 'method'], ['cloudvoter0002', 'method'], ['cloudvoter0003', 'method'],
    ['cloudvoter0004', 'reuse'], ['cloudvoter0005', 'reuse'], ['cloudvoter0006', 'sharing'],
  ]) {
    await api(`/api/rooms/${cloudRoom.code}/vote`, { method: 'POST', who, body: { idx: 0, value: word } });
  }

  const screen = await newPage(await browser.createBrowserContext());
  const screenErrors = [];
  screen.on('pageerror', (e) => screenErrors.push(String(e.message)));
  await screen.setViewport({ width: 1280, height: 900 });
  await screen.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
  await screen.evaluate((c, k) => localStorage.setItem('pollen.rooms', JSON.stringify([{ code: c, adminKey: k, expiresAt: Date.now() + 3600e3 }])), cloudRoom.code, cloudRoom.adminKey);
  await screen.goto(`${BASE}/p/${cloudRoom.code}`, { waitUntil: 'domcontentloaded' });
  await screen.waitForSelector('.cloud-svg text', { timeout: 10000 });

  const png = await screen.evaluate(async () => {
    const drawn = [...document.querySelectorAll('.cloud-svg text')].map((n) => n.textContent);
    // The box the screen cropped its cloud to. The picture must be that box at
    // twice the size and nothing else: an image of its own dimensions would be
    // a second layout, which is exactly what cloudGeometry exists to prevent.
    const [, , boxW, boxH] = document.querySelector('.cloud-svg').getAttribute('viewBox').split(' ').map(Number);
    const strip = document.querySelector('.cloud .hint') ? 40 : 0;
    // The download goes out through a blob URL and an <a>. Borrowing
    // createObjectURL is the only way to read what was actually drawn without
    // a file landing in the runner's downloads.
    let caught = null;
    const real = URL.createObjectURL.bind(URL);
    URL.createObjectURL = (blob) => { caught = blob; return real(blob); };
    const button = [...document.querySelectorAll('.controls .btn')]
      .find((b) => b.textContent.match(/the cloud|Wolke herunter|la nube/));
    if (!button) { URL.createObjectURL = real; return { button: false, drawn }; }
    button.click();
    for (let i = 0; i < 80 && !caught; i += 1) await new Promise((r) => setTimeout(r, 50));
    URL.createObjectURL = real;
    if (!caught) return { button: true, blob: false, drawn };

    const bitmap = await createImageBitmap(caught);
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(bitmap, 0, 0);
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    // A PNG of the right size proves nothing about what is in it: an empty
    // rectangle would pass every other check here. The top-left corner is
    // background by construction, so anything far from it is a word.
    const corner = [pixels[0], pixels[1], pixels[2]];
    let ink = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      if (Math.abs(pixels[i] - corner[0]) + Math.abs(pixels[i + 1] - corner[1])
        + Math.abs(pixels[i + 2] - corner[2]) > 30) ink += 1;
    }
    return {
      button: true, blob: true, drawn,
      type: caught.type, size: caught.size,
      width: bitmap.width, height: bitmap.height,
      expected: { width: Math.round(boxW * 2), height: Math.round((boxH + strip) * 2) },
      ink, corner, of: pixels.length / 4,
    };
  });

  ok('the word cloud comes back as a PNG', png.blob === true && png.type === 'image/png', png);
  ok('it is the box on the screen, at twice the size, for a slide',
    png.width === png.expected?.width && png.height === png.expected?.height,
    { got: [png.width, png.height], expected: png.expected });
  ok('and it carries the words rather than a blank rectangle',
    png.ink > 2000 && png.ink < png.of * 0.9, { ink: png.ink, of: png.of });
  ok('the three answers are on the screen it was taken from',
    png.drawn.length === 3, png.drawn);
  ok('the page raised no error drawing it', screenErrors.length === 0, screenErrors);

  // A cloud that cannot fit everything. The screen says how many were left
  // out; this is the list of which, and it belongs to the tools rather than to
  // the wall, so it has to disappear in full screen with the rest of them.
  // A word is dropped when it cannot be drawn without covering another, which
  // is what a long word said by many people does: the more often it was said
  // the larger it is set, and the largest of these is wider than the box.
  const crowd = [];
  for (const [word, times] of [
    ['Zusammenarbeitsvereinbarungsdurchfuehrung', 4],
    ['Genehmigungsverfahrensbeschleunigungsgesetz', 4],
    ['Forschungsdatenmanagementrichtlinie', 3],
  ]) {
    for (let n = 0; n < times; n += 1) crowd.push(word);
  }
  for (const [i, word] of crowd.entries()) {
    await api(`/api/rooms/${cloudRoom.code}/vote`, {
      method: 'POST', who: `crowdvoter${String(i).padStart(4, '0')}`, body: { idx: 0, value: word },
    });
  }
  await screen.reload({ waitUntil: 'domcontentloaded' });
  await screen.waitForSelector('.cloud-svg text', { timeout: 10000 });
  const left = await screen.evaluate(async () => {
    await new Promise((r) => setTimeout(r, 800));
    const box = document.querySelector('.dropped');
    const said = document.querySelector('.cloud .hint')?.textContent || '';
    const shown = box && !box.hidden;
    // The same page, told it is being projected: the tools row goes away and
    // this list with it, because the room is not the audience for it.
    document.body.dataset.presenting = 'true';
    const hiddenWhilePresenting = getComputedStyle(document.querySelector('.present-tools')).display === 'none';
    document.body.dataset.presenting = 'false';
    return {
      shown,
      listed: box ? box.querySelectorAll('li').length : 0,
      summary: box?.querySelector('summary')?.textContent || '',
      said,
      hiddenWhilePresenting,
    };
  });
  const saidCount = Number((left.said.match(/\d+/) || [])[0]);
  ok('the words a cloud could not fit are listed for the presenter',
    left.shown === true && left.listed > 0, left);
  ok('and the list is as long as the screen says it is',
    left.listed === saidCount, { listed: left.listed, said: left.said });
  ok('the count in the summary agrees too',
    Number((left.summary.match(/\d+/) || [])[0]) === left.listed, left.summary);
  ok('and the room never sees it, because it goes with the tools in full screen',
    left.hiddenWhilePresenting === true, left);

  await screen.browserContext().close();
  await fetch(`${BASE}/api/rooms/${cloudRoom.code}/admin`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-pollen-key': cloudRoom.adminKey },
    body: JSON.stringify({ action: 'close' }),
  });
}

// The ink of the words in a cloud. The layout keeps boxes apart, and a box
// that is not the ink of its word lets the tail of a g, p or y touch the word
// underneath: with these answers "Trust" sat on the p of "Transparency". Only
// a browser can say where the ink is, so the check is here.
{
  const inkRoom = await api('/api/rooms', {
    method: 'POST',
    body: { locale: 'en', questions: [{ type: 'cloud', prompt: 'One word for open science' }] },
  });
  await api(`/api/rooms/${inkRoom.code}/admin`, {
    method: 'POST', key: inkRoom.adminKey, body: { action: 'goto', payload: { idx: 0 } },
  });
  const said = [
    'Access', 'Access', 'Access', 'Access', 'Access', 'Reuse', 'Reuse', 'Reuse', 'Reuse',
    'Transparency', 'Transparency', 'Transparency', 'Rigour', 'Rigour', 'Funding', 'Funding', 'Trust',
    'Slower', 'Credit', 'Messy', 'Provenance', 'Licences', 'Care', 'Metadata',
  ];
  for (const [i, word] of said.entries()) {
    await api(`/api/rooms/${inkRoom.code}/vote`, {
      method: 'POST', who: 'inkvoter' + String(i).padStart(6, '0'), body: { idx: 0, value: word },
    });
  }
  const wall = await newPage(await browser.createBrowserContext());
  await wall.setViewport({ width: 1280, height: 900 });
  await wall.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
  await wall.evaluate((c, k) => localStorage.setItem('pollen.rooms', JSON.stringify([{ code: c, adminKey: k, expiresAt: Date.now() + 3600e3 }])), inkRoom.code, inkRoom.adminKey);
  await wall.goto(`${BASE}/p/${inkRoom.code}`, { waitUntil: 'domcontentloaded' });
  await wall.waitForSelector('.cloud-svg text', { timeout: 10000 });
  await wall.evaluate(() => document.fonts.ready);
  const ink = await wall.evaluate(() => {
    const ctx = document.createElement('canvas').getContext('2d');
    const family = getComputedStyle(document.body).getPropertyValue('--disp').trim();
    const boxes = [...document.querySelectorAll('.cloud-svg text')].map((node) => {
      const [, tx, ty] = node.getAttribute('transform').match(/translate\(([-\d.]+) ([-\d.]+)\)/).map(Number);
      const turned = node.getAttribute('transform').includes('rotate');
      const base = Number(node.getAttribute('y'));
      ctx.font = `${node.getAttribute('font-weight')} ${node.getAttribute('font-size')}px ${family}`;
      const m = ctx.measureText(node.firstChild.textContent);
      const half = m.width / 2;
      const top = base - m.actualBoundingBoxAscent;
      const bottom = base + m.actualBoundingBoxDescent;
      // Turned by -90 degrees, a point (x, y) of the word lands at (y, -x).
      return turned
        ? { label: node.firstChild.textContent, x0: tx + top, x1: tx + bottom, y0: ty - half, y1: ty + half }
        : { label: node.firstChild.textContent, x0: tx - half, x1: tx + half, y0: ty + top, y1: ty + bottom };
    });
    const touching = [];
    for (let i = 0; i < boxes.length; i += 1) {
      for (let j = i + 1; j < boxes.length; j += 1) {
        const a = boxes[i]; const b = boxes[j];
        if (a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1) touching.push(a.label + ' / ' + b.label);
      }
    }
    return { words: boxes.length, touching, baselines: document.querySelectorAll('.cloud-svg text[dominant-baseline]').length };
  });
  ok('a cloud of the thirteen words of the README draws them all', ink.words === 13, ink.words);
  ok('and the ink of no word touches the ink of another', ink.touching.length === 0, ink.touching);
  await wall.browserContext().close();
  await fetch(`${BASE}/api/rooms/${inkRoom.code}/admin`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-pollen-key': inkRoom.adminKey },
    body: JSON.stringify({ action: 'close' }),
  });
}

// The picture on a question, end to end through a real browser: this is the
// only place the rescale-and-re-encode loop in imagefile.js can run at all,
// because it needs a canvas. Node cannot see it, so if this block goes it goes
// untested wholesale.
{
  const shot = await newPage();
  const shotErrors = [];
  shot.on('pageerror', (e) => shotErrors.push(String(e.message)));
  await shot.setViewport({ width: 1280, height: 900 });
  await shot.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
  await shot.waitForSelector('.card-lead .btn-brand', { timeout: 8000 });
  await shot.evaluate(() => document.querySelector('.card-lead .btn-brand').click());
  await shot.waitForSelector('.q-card input[type=file]', { timeout: 8000 });
  await shot.evaluate(() => {
    const n = document.querySelector('.q-card input[type=text]');
    n.value = 'Which of these two plots?';
    n.dispatchEvent(new Event('input', { bubbles: true }));
    const o = document.querySelectorAll('.q-card .opt-row input[type=text]');
    o[0].value = 'left'; o[0].dispatchEvent(new Event('input', { bubbles: true }));
    o[1].value = 'right'; o[1].dispatchEvent(new Event('input', { bubbles: true }));
  });

  // A photograph-sized, noisy image: 2400x1600 is larger than the 1280 cap, so
  // the rescale runs, and the noise stops the encoder reaching the size cap for
  // free the way a flat colour would.
  const picture = new URL('../.tmp-ui-picture.png', import.meta.url).pathname;
  makePhotoPng(picture, 2400, 1600);
  const before = statSync(picture).size;
  const input = await shot.$('.q-card input[type=file]');
  await input.uploadFile(picture);
  await shot.waitForSelector('.q-image-thumb', { timeout: 15000 });

  const shrunk = await shot.evaluate(() => ({
    note: document.querySelector('.q-image .hint[role=status]')?.textContent || '',
    src: document.querySelector('.q-image-thumb')?.getAttribute('src') || '',
    hasAlt: !!document.querySelector('.q-image input[type=text]'),
  }));
  const kb = Number((shrunk.note.match(/(\d+)\s*KB/) || [])[1]);
  ok('a photograph larger than the cap is accepted, not refused',
    shrunk.src.startsWith('data:image/'), shrunk.src.slice(0, 40));
  ok('and comes out under a hundred kilobytes', kb > 0 && kb <= 100, { kb, before });
  ok('the browser did the shrinking, not the presenter', before > 400 * 1024, before);
  ok('a description can be written once there is a picture', shrunk.hasAlt);

  // The other branch, which a picture that fits can never reach: an image no
  // quality setting will squeeze under the cap is refused, and the refusal
  // names a cause the presenter can act on rather than apologising.
  {
    const impossible = new URL('../.tmp-ui-noise.png', import.meta.url).pathname;
    makeNoisePng(impossible, 2400, 1600);
    const solo = await newPage();
    await solo.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
    await solo.waitForSelector('.card-lead .btn-brand', { timeout: 8000 });
    await solo.evaluate(() => document.querySelector('.card-lead .btn-brand').click());
    await solo.waitForSelector('.q-card input[type=file]', { timeout: 8000 });
    await (await solo.$('.q-card input[type=file]')).uploadFile(impossible);
    await solo.waitForFunction(
      () => (document.querySelector('.q-image [role=status]')?.textContent || '').length > 20
        && !document.querySelector('.q-image [role=status]').textContent.includes('…'),
      { timeout: 20000 },
    );
    const refusal = await solo.evaluate(() => ({
      note: document.querySelector('.q-image [role=status]')?.textContent || '',
      thumb: !!document.querySelector('.q-image-thumb'),
      cleared: document.querySelector('.q-card input[type=file]')?.value === '',
    }));
    ok('an image that cannot fit is refused rather than mangled', !refusal.thumb, refusal);
    ok('and the refusal says what to do about it', /crop|recort|zuschneiden/i.test(refusal.note), refusal.note);
    ok('the field is cleared so the same file can be tried again', refusal.cleared, refusal);
    await solo.close();
    rmSync(impossible, { force: true });
  }

  await shot.evaluate(() => {
    const alt = document.querySelector('.q-image input[type=text]');
    alt.value = 'Two scatter plots'; alt.dispatchEvent(new Event('input', { bubbles: true }));
    document.querySelector('.actions-end .btn-brand').click();
  });
  await shot.waitForSelector('.join-code', { timeout: 15000 });
  const picCode = await shot.evaluate(() => document.querySelector('.join-code').textContent.trim());
  const picKey = await shot.evaluate(() => JSON.parse(localStorage.getItem('pollen.rooms') || '[]').find((r) => r.code === document.querySelector('.join-code').textContent.trim())?.adminKey || '');
  // The controls appear when the presenter socket opens, not when the page
  // renders. Clicking without waiting worked on a warm run and threw on a cold
  // one, which is the definition of a flaky check rather than a passing one.
  await shot.waitForSelector('.controls .btn-brand', { timeout: 15000 });
  await shot.evaluate(() => document.querySelector('.controls .btn-brand').click());
  await shot.waitForSelector('.stage-image', { timeout: 10000 });
  // The element existing is not the picture arriving. Waiting only for the
  // selector measured an <img> that had not decoded yet, which reported a
  // width of zero, and the "at most 1280 across" check below passed on that
  // zero: a green line proving nothing.
  await shot.waitForFunction(
    () => { const i = document.querySelector('.stage-image'); return i && i.complete && i.naturalWidth > 0; },
    { timeout: 15000 },
  );

  const onStage = await shot.evaluate(() => {
    const img = document.querySelector('.stage-image');
    return { src: img.getAttribute('src'), alt: img.getAttribute('alt'), width: img.naturalWidth, complete: img.complete };
  });
  ok('the projected screen shows the picture', onStage.complete && onStage.width > 0, onStage);
  ok('and fetches it rather than carrying it in the socket',
    onStage.src.startsWith('/api/rooms/') && onStage.src.includes('/image?idx='), onStage.src);
  ok('the description reaches the projected screen', onStage.alt === 'Two scatter plots', onStage.alt);
  ok('the picture is at most 1280 across, as the cap says',
    onStage.width > 0 && onStage.width <= 1280, onStage.width);

  // The phone gets it inline, which is the half that costs no request.
  const phoneContext = await browser.createBrowserContext();
  const phone = await newPage(phoneContext);
  await phone.setViewport({ width: 390, height: 780 });
  const phoneRequests = [];
  phone.on('request', (r) => phoneRequests.push(r.url()));
  await phone.goto(`${BASE}/${picCode}`, { waitUntil: 'domcontentloaded' });
  await phone.waitForSelector('.q-image-shown', { timeout: 10000 });
  await phone.waitForFunction(
    () => { const i = document.querySelector('.q-image-shown'); return i && i.complete && i.naturalWidth > 0; },
    { timeout: 15000 },
  );
  const onPhone = await phone.evaluate(() => {
    const img = document.querySelector('.q-image-shown');
    return { src: img.getAttribute('src').slice(0, 24), alt: img.getAttribute('alt'), width: img.naturalWidth };
  });
  ok('a phone shows the picture too', onPhone.width > 0, onPhone);
  ok('a phone gets it inline, at no request of its own',
    onPhone.src.startsWith('data:image/') && !phoneRequests.some((u) => u.includes('/image?idx=')),
    { src: onPhone.src, fetched: phoneRequests.filter((u) => u.includes('/image')) });
  ok('the description reaches the phone', onPhone.alt === 'Two scatter plots', onPhone.alt);
  ok('the picture page raised no errors', shotErrors.length === 0, shotErrors);

  await phoneContext.close();
  rmSync(picture, { force: true });
  // The key is read from the page's own storage. Read under a wrong name it
  // was empty, the close was refused, the room stayed open, and `wrangler dev`
  // then dropped the request that followed the refusal.
  const shut = await fetch(`${BASE}/api/rooms/${picCode}/admin`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-pollen-key': picKey },
    body: JSON.stringify({ action: 'close' }),
  });
  ok('the room with the picture is closed with the key the page stored', shut.status === 200, shut.status);
}

// Nothing a room can type may push the page sideways. This started as a
// throwaway probe after the "Add option" button was found out of line, and it
// found nine separate places where one long unbroken word ran off the screen:
// every chart's label, the ranking list, an audience question on the projected
// board, the question itself in both views, a phone's answer buttons, a scale's
// end labels and its row of steps. On a wall that is a bar running off the
// edge; on a phone it is a page that scrolls sideways under a thumb.
//
// The measurement is scrollWidth against clientWidth, NOT the element's
// rectangle. A first version compared rectangles and reported the page clean
// while the question's text overflowed its own box by 2400 pixels, because the
// box was the right width and only its contents were not.
{
  // German compounds are the honest case: real words, no spaces, and the
  // caps allow every length used here.
  const long = (n) => 'Zusammenarbeitsvereinbarungsdurchfuehrungsverordnungsentwurfsbegruendung'.repeat(4).slice(0, n);
  const prompt = long(LIMITS_PROMPT);
  const option = long(LIMITS_OPTION);

  const wide = await api('/api/rooms', {
    method: 'POST',
    body: {
      locale: 'en',
      questions: [
        { type: 'choice', prompt, options: [option, 'short'], chart: 'bars' },
        { type: 'choice', prompt, options: [option, 'short'], chart: 'donut' },
        { type: 'choice', prompt, options: [option, 'short'], chart: 'dots' },
        { type: 'scale', prompt, steps: 10, labels: { min: option, max: option } },
        { type: 'rank', prompt, options: [option, 'b', 'c'] },
        { type: 'qa', prompt, moderation: false },
        { type: 'choice', prompt, options: [option, 'short'], open: true },
      ],
    },
  });
  const names = ['bars', 'donut', 'dots', 'scale', 'rank', 'audience questions', 'an open option'];

  // A vote only counts for the question the room is on, so each one is opened
  // before it is answered rather than filling the room up front.
  const answer = async (i) => {
    await api(`/api/rooms/${wide.code}/admin`, { method: 'POST', key: wide.adminKey, body: { action: 'goto', payload: { idx: i } } });
    if (i < 3) {
      for (const pick of [0, 0, 1]) {
        await api(`/api/rooms/${wide.code}/vote`, { method: 'POST', who: `wide-voter-${i}${pick}`, body: { idx: i, value: [pick] } });
      }
    } else if (names[i] === 'scale') {
      for (const v of [2, 5, 9]) await api(`/api/rooms/${wide.code}/vote`, { method: 'POST', who: `wide-voter-${i}${v}`, body: { idx: i, value: v } });
    } else if (names[i] === 'rank') {
      await api(`/api/rooms/${wide.code}/vote`, { method: 'POST', who: `wide-voter-${i}`, body: { idx: i, value: [0, 1, 2] } });
    } else if (names[i] === 'an open option') {
      // The worst case this feature can produce: a bar whose label the room
      // typed, as long as an option may be, with nowhere to break.
      await api(`/api/rooms/${wide.code}/vote`, { method: 'POST', who: `wide-voter-${i}`, body: { idx: i, value: { picks: [], text: long(LIMITS_OPTION) } } });
    } else {
      await api(`/api/rooms/${wide.code}/vote`, { method: 'POST', who: `wide-voter-${i}`, body: { idx: i, value: long(LIMITS_QA) } });
    }
  };

  const overflowing = () => {
    const page = document.documentElement;
    const bad = [...document.querySelectorAll('*')]
      // SVG is measured by its own rules and sizes itself: the word cloud and
      // the donut both draw <text> that reports a scrollWidth unrelated to any
      // box, and reading it as overflow made the check cry wolf on two charts
      // that render correctly.
      .filter((e) => !(e instanceof SVGElement) && !e.closest('svg'))
      // A deliberately zero-width element has no box to overflow. The mean
      // marker on a histogram is one: a 0px absolutely-positioned rule whose
      // label hangs off it by design, reported as overflow on every scale.
      .filter((e) => e.clientWidth > 0)
      .filter((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX === 'visible')
      .map((e) => (typeof e.className === 'string' && e.className) || e.tagName);
    return { page: page.scrollWidth, view: page.clientWidth, bad: [...new Set(bad)].slice(0, 4) };
  };

  // The page is LOADED at each width rather than resized into it. The bars and
  // the word cloud size themselves in pixels through element.style at render
  // time, so resizing without a redraw measures a layout computed for the old
  // width: a first version did that and reported a 390px projector overflowing
  // by 446 pixels, which was the check's own doing and not the stylesheet's.
  // A projector arrives at its size; it does not get dragged narrower.
  const wideContext = await browser.createBrowserContext();
  const stage = await newPage(wideContext);
  await stage.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
  await stage.evaluate((c, k) => localStorage.setItem('pollen.rooms', JSON.stringify([{ code: c, adminKey: k, expiresAt: Date.now() + 3600e3 }])), wide.code, wide.adminKey);

  const spills = [];
  for (const [where, path, width] of [['projector', `/p/${wide.code}`, 1280], ['projector', `/p/${wide.code}`, 390], ['phone', `/${wide.code}`, 390]]) {
    const pg = where === 'phone' ? await newPage(await browser.createBrowserContext()) : stage;
    await pg.setViewport({ width, height: 900 });
    for (let i = 0; i < names.length; i += 1) {
      await answer(i);
      await pg.goto(BASE + path, { waitUntil: 'domcontentloaded' });
      await pg.waitForSelector(where === 'phone' ? '.join-stage' : '.stage', { timeout: 15000 });
      await new Promise((r) => setTimeout(r, 500));
      const res = await pg.evaluate(overflowing);
      if (res.page > res.view || res.bad.length) spills.push(`${names[i]} on the ${where} at ${width}px: ${res.page}>${res.view} ${res.bad.join(', ')}`);
    }
    if (where === 'phone') await pg.browserContext().close();
  }
  ok('nothing a room can type pushes the page sideways', spills.length === 0, spills);

  await wideContext.close();
  await fetch(`${BASE}/api/rooms/${wide.code}/admin`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-pollen-key': wide.adminKey },
    body: JSON.stringify({ action: 'close' }),
  });
}

await browser.close();
await fetch(`${BASE}/api/rooms/${room.code}/admin`, {
  method: 'POST',
  headers: { 'content-type': 'application/json', 'x-pollen-key': room.key },
  body: JSON.stringify({ action: 'close' }),
});

// Checks are printed as they happen, so a run that hangs still shows how far it
// reached. Only the tally is printed here.
const failed = out.filter((line) => line.startsWith('FAIL'));
console.log(`\n${out.length - failed.length} passed, ${failed.length} failed`);
console.log(errors.length === 0 ? 'no page errors' : 'PAGE ERRORS:\n' + [...new Set(errors)].join('\n'));
process.exit(out.some((l) => l.startsWith('FAIL')) || errors.length ? 1 : 0);
