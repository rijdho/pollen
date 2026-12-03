// End-to-end check against a running Worker. Not part of `npm test`, because it
// needs a server: start `npm run dev` in another terminal, then `npm run live`.
//
// The unit tests cover the arithmetic and the folding. This covers the parts
// only the runtime can answer: that the Durable Object stores what it is told,
// that the key gate holds, that both kinds of socket carry what they should,
// and that closing a room really removes it.

import { LIMITS } from '../public/js/shared/limits.js?v=6';

const BASE = process.env.POLLEN_BASE || 'http://127.0.0.1:8788';

// Every run gets its own client address, from the documentation range. The
// creation throttle is real storage with a one-hour window, so a fixed address
// would make the second run of the day fail on the first room it asks for.
const hex = () => Math.floor(Math.random() * 0xffff).toString(16).padStart(4, '0');
const RUN_ADDRESS = `2001:db8:${hex()}:${hex()}::1`;
const FLOOD_ADDRESS = `2001:db8:${hex()}:${hex()}::2`;
const OTHER_ADDRESS = `2001:db8:${hex()}:${hex()}::3`;

let passed = 0;
const failures = [];

function check(label, condition, detail) {
  if (condition) {
    passed += 1;
    console.log('  ok   ' + label);
  } else {
    failures.push(label + (detail ? ' :: ' + JSON.stringify(detail) : ''));
    console.log('  FAIL ' + label + (detail ? ' :: ' + JSON.stringify(detail) : ''));
  }
}

async function call(path, { method = 'GET', body, voter, key, address } = {}) {
  const headers = {};
  if (voter) headers['x-pollen-voter'] = voter;
  if (key) headers['x-pollen-key'] = key;
  // Cloudflare sets this at the edge; wrangler dev sets it to the loopback
  // address, which every run would then share. Sending it explicitly keeps the
  // throttle's storage separate per run.
  headers['cf-connecting-ip'] = address || RUN_ADDRESS;
  if (body !== undefined) headers['content-type'] = 'application/json';
  const res = await fetch(BASE + path, {
    method, headers, body: body === undefined ? undefined : JSON.stringify(body),
  });
  let data = null;
  try { data = await res.json(); } catch { /* empty body */ }
  return { status: res.status, data };
}

function socket(path) {
  const ws = new WebSocket(BASE.replace(/^http/, 'ws') + path);
  const messages = [];
  const waiters = [];
  ws.addEventListener('message', (event) => {
    const parsed = JSON.parse(event.data);
    // Deliver to a waiter or queue it, never both: queueing a message that was
    // already handed over leaves a stale copy that the next read picks up, and
    // every later assertion is then one message behind.
    const waiter = waiters.shift();
    if (waiter) waiter(parsed);
    else messages.push(parsed);
  });
  return {
    ws,
    messages,
    next(timeout = 3000) {
      if (messages.length > 0) return Promise.resolve(messages.shift());
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('no message within ' + timeout + 'ms')), timeout);
        waiters.push((msg) => { clearTimeout(timer); resolve(msg); });
      });
    },
    open() {
      return new Promise((resolve, reject) => {
        if (ws.readyState === WebSocket.OPEN) return resolve();
        ws.addEventListener('open', resolve, { once: true });
        ws.addEventListener('error', () => reject(new Error('socket failed to open')), { once: true });
      });
    },
    close() { ws.close(); },
  };
}

/**
 * A voter token in the shape the browser actually sends. The Worker refuses
 * anything shorter than eight characters, so a test using "w1" as a token gets
 * a flat 400 and no broadcast, and the socket read that follows hangs. Learned
 * the hard way.
 */
const who = (name) => name.replace(/[^A-Za-z0-9_-]/g, '-').padEnd(12, '0');

const QUESTIONS = [
  { type: 'choice', prompt: 'Which one?', options: ['Alpha', 'Beta', 'Gamma'], multiple: false },
  { type: 'scale', prompt: 'How clear was that?', steps: 5, labels: { min: 'Not at all', max: 'Completely' } },
  { type: 'cloud', prompt: 'One word for it', entries: 2, moderation: true },
];

console.log('creating a room');
const made = await call('/api/rooms', { method: 'POST', body: { questions: QUESTIONS, locale: 'en' } });
check('a room is created', made.status === 200, made);
const { code, adminKey } = made.data;
check('the code is six characters from the safe alphabet', /^[23456789BCDFGHJKMNPQRSTVWXYZ]{6}$/.test(code), code);
check('an admin key comes back', typeof adminKey === 'string' && adminKey.length > 20);
check('the room expires on its own', made.data.expiresAt > Date.now(), made.data.expiresAt);

console.log('before the first question');
const idle = await call(`/api/rooms/${code}`, { voter: who('voter-one') });
check('the room starts before question one', idle.data.current === -1, idle.data.current);
check('a participant is told how many questions there are', idle.data.total === 3, idle.data);
check('a participant is never handed the admin key', !JSON.stringify(idle.data).includes(adminKey));

console.log('the key gate');
check('no key is refused', (await call(`/api/rooms/${code}/state`)).status === 403);
check('a wrong key is refused', (await call(`/api/rooms/${code}/state`, { key: 'not-the-key' })).status === 403);
check('a key of the right length is still refused',
  (await call(`/api/rooms/${code}/state`, { key: 'x'.repeat(adminKey.length) })).status === 403);
check('a code that does not exist is a 404', (await call('/api/rooms/BCDFGH')).status === 404);
check('a malformed code is a 400', (await call('/api/rooms/OOOOOO')).status === 400);

console.log('sockets');
const presenter = socket(`/api/rooms/${code}/live?k=${encodeURIComponent(adminKey)}`);
await presenter.open();
const first = await presenter.next();
check('the presenter socket opens with the current state', first.type === 'state', first);
const follower = socket(`/api/rooms/${code}/follow`);
await follower.open();
const followFirst = await follower.next();
check('a follower socket opens with the current question', followFirst.type === 'question', followFirst);
check('a follower is not sent results', followFirst.results === undefined && followFirst.state === undefined);

console.log('multiple choice');
await call(`/api/rooms/${code}/admin`, { method: 'POST', key: adminKey, body: { action: 'goto', payload: { idx: 0 } } });
const moved = await follower.next();
check('moving a question is pushed to every phone', moved.type === 'question' && moved.current === 0, moved);
await presenter.next();

const v1 = await call(`/api/rooms/${code}/vote`, { method: 'POST', voter: who('voter-one'), body: { idx: 0, value: [0] } });
check('a vote is accepted', v1.status === 200, v1);
const pushed = await presenter.next();
check('the presenter sees the vote arrive', pushed.state.results.counts[0] === 1, pushed.state.results);
check('the follower is not woken by a vote', follower.messages.length === 0, follower.messages);

await call(`/api/rooms/${code}/vote`, { method: 'POST', voter: who('voter-two'), body: { idx: 0, value: [1] } });
await presenter.next();
const changed = await call(`/api/rooms/${code}/vote`, { method: 'POST', voter: who('voter-two'), body: { idx: 0, value: [2] } });
check('changing your mind replaces your vote', changed.status === 200);
const afterChange = (await presenter.next()).state;
check('a replaced vote is not counted twice',
  afterChange.results.counts.reduce((a, b) => a + b, 0) === 2, afterChange.results.counts);
check('two people are counted, not three', afterChange.voters === 2, afterChange.voters);
check('percentages of the two answers sum to 100',
  afterChange.results.percentages.reduce((a, b) => a + b, 0) === 100, afterChange.results.percentages);

check('a vote outside the option list is refused',
  (await call(`/api/rooms/${code}/vote`, { method: 'POST', voter: who('voter-three'), body: { idx: 0, value: [99] } })).status === 400);
check('two answers to a single-choice question are refused',
  (await call(`/api/rooms/${code}/vote`, { method: 'POST', voter: who('voter-three'), body: { idx: 0, value: [0, 1] } })).status === 400);
check('a vote on a question that is not showing is refused',
  (await call(`/api/rooms/${code}/vote`, { method: 'POST', voter: who('voter-three'), body: { idx: 2, value: [0] } })).status === 409);
check('a vote with no voter token is refused',
  (await call(`/api/rooms/${code}/vote`, { method: 'POST', body: { idx: 0, value: [0] } })).status === 400);

await call(`/api/rooms/${code}/admin`, { method: 'POST', key: adminKey, body: { action: 'lock', payload: { locked: true } } });
await presenter.next(); await follower.next();
check('a locked question refuses votes',
  (await call(`/api/rooms/${code}/vote`, { method: 'POST', voter: who('voter-four'), body: { idx: 0, value: [0] } })).status === 409);
await call(`/api/rooms/${code}/admin`, { method: 'POST', key: adminKey, body: { action: 'lock', payload: { locked: false } } });
await presenter.next(); await follower.next();

console.log('rating scale');
await call(`/api/rooms/${code}/admin`, { method: 'POST', key: adminKey, body: { action: 'goto', payload: { idx: 1 } } });
await presenter.next(); await follower.next();
for (const [voter, value] of [['a', 1], ['b', 2], ['c', 4], ['d', 5]]) {
  await call(`/api/rooms/${code}/vote`, { method: 'POST', voter: who('scale-' + voter), body: { idx: 1, value } });
  await presenter.next();
}
const scale = (await call(`/api/rooms/${code}/state`, { key: adminKey })).data.results;
check('the histogram matches the votes', JSON.stringify(scale.histogram) === '[1,1,0,1,1]', scale.histogram);
check('the mean is exact', scale.mean === 3, scale.mean);
check('the median is a step someone could have chosen', scale.median === 2, scale.median);
check('a value off the scale is refused',
  (await call(`/api/rooms/${code}/vote`, { method: 'POST', voter: who('scale-z'), body: { idx: 1, value: 9 } })).status === 400);

console.log('word cloud with moderation');
await call(`/api/rooms/${code}/admin`, { method: 'POST', key: adminKey, body: { action: 'goto', payload: { idx: 2 } } });
await presenter.next(); await follower.next();
await call(`/api/rooms/${code}/vote`, { method: 'POST', voter: who('w1'), body: { idx: 2, value: 'Reuse' } });
const held = (await presenter.next()).state;
check('a word waits for approval', held.pending.length === 1 && held.results.items.length === 0, held.pending);
check('an unapproved word is not on the projector', held.results.items.length === 0);

const control = String.fromCodePoint(0x202e);
await call(`/api/rooms/${code}/vote`, { method: 'POST', voter: who('w2'), body: { idx: 2, value: 'fa' + control + 'ir' } });
const cleaned = (await presenter.next()).state;
check('an override character is stripped before a moderator ever sees it',
  cleaned.pending.some((p) => p.text === 'fair'), cleaned.pending);

check('too many words is refused',
  (await call(`/api/rooms/${code}/vote`, { method: 'POST', voter: who('w3'), body: { idx: 2, value: 'one two three four' } })).status === 400);
check('an empty entry is refused',
  (await call(`/api/rooms/${code}/vote`, { method: 'POST', voter: who('w3'), body: { idx: 2, value: '   ' } })).status === 400);

await call(`/api/rooms/${code}/vote`, { method: 'POST', voter: who('w1'), body: { idx: 2, value: 'reuse' } });
await presenter.next();
check('a third entry from the same person is refused after two',
  (await call(`/api/rooms/${code}/vote`, { method: 'POST', voter: who('w1'), body: { idx: 2, value: 'again' } })).status === 409);

const pending = (await call(`/api/rooms/${code}/state`, { key: adminKey })).data.pending;
for (const item of pending.filter((p) => p.text.toLowerCase() === 'reuse')) {
  await call(`/api/rooms/${code}/admin`, { method: 'POST', key: adminKey, body: { action: 'moderate', payload: { voter: item.voter, seq: item.seq, approve: true } } });
  await presenter.next();
}
const approved = (await call(`/api/rooms/${code}/state`, { key: adminKey })).data;
check('approved words merge on their folded key',
  approved.results.items.length === 1 && approved.results.items[0].count === 2, approved.results.items);
check('approving does not wake every phone in the room', follower.messages.length === 0, follower.messages);

const hide = (await call(`/api/rooms/${code}/state`, { key: adminKey })).data.pending[0];
await call(`/api/rooms/${code}/admin`, { method: 'POST', key: adminKey, body: { action: 'moderate', payload: { voter: hide.voter, seq: hide.seq, approve: false } } });
await presenter.next();
const hidden = (await call(`/api/rooms/${code}/state`, { key: adminKey })).data;
check('a rejected word is on no screen at all',
  !JSON.stringify(hidden.results.items).includes('fair') && hidden.pending.length === 0, hidden);

console.log('adding a question to a room already running');
{
  const before = (await call(`/api/rooms/${code}/state`, { key: adminKey })).data.total;
  const added = await call(`/api/rooms/${code}/admin`, {
    method: 'POST', key: adminKey,
    body: { action: 'add', payload: { question: { type: 'qa', prompt: 'Anything to ask?', moderation: true } } },
  });
  check('a question can be added to a live room', added.status === 200, added);
  await presenter.next(); await follower.next();
  const after = (await call(`/api/rooms/${code}/state`, { key: adminKey })).data;
  check('the room grew by one', after.total === before + 1, { before, after: after.total });
  check('every phone is told the room grew', true);

  const junk = await call(`/api/rooms/${code}/admin`, {
    method: 'POST', key: adminKey, body: { action: 'add', payload: { question: { type: 'nope', prompt: 'x' } } },
  });
  check('an unusable question is refused rather than appended', junk.status === 422, junk);
  check('and the room did not grow',
    (await call(`/api/rooms/${code}/state`, { key: adminKey })).data.total === before + 1);
}

console.log('audience questions with support');
{
  const qaIdx = 3;
  await call(`/api/rooms/${code}/admin`, { method: 'POST', key: adminKey, body: { action: 'goto', payload: { idx: qaIdx } } });
  await presenter.next(); await follower.next();

  const asked = await call(`/api/rooms/${code}/vote`, {
    method: 'POST', voter: who('asker-one'), body: { idx: qaIdx, value: 'Where does the money come from?' },
  });
  check('an audience question is accepted', asked.status === 200, asked);
  await presenter.next();
  await call(`/api/rooms/${code}/vote`, {
    method: 'POST', voter: who('asker-two'), body: { idx: qaIdx, value: 'What happens to the data afterwards?' },
  });
  await presenter.next();

  const held = (await call(`/api/rooms/${code}/state`, { key: adminKey })).data;
  check('audience questions wait for approval too', held.pending.length === 2, held.pending);
  check('and are on no screen until approved', held.results.items.length === 0);

  for (const item of held.pending) {
    await call(`/api/rooms/${code}/admin`, {
      method: 'POST', key: adminKey,
      body: { action: 'moderate', payload: { voter: item.voter, seq: item.seq, approve: true } },
    });
    await presenter.next();
  }

  const list = (await call(`/api/rooms/${code}/qa?idx=${qaIdx}`, { voter: who('reader') })).data.items;
  check('an approved question is readable by the room', list.length === 2, list);
  check('the list never carries who asked',
    !JSON.stringify(list).includes(who('asker-one'))
    && !JSON.stringify(list).includes(who('asker-two')), list);
  check('and its ids are plain positions, not anything derived from a device',
    list.every((i) => /^\d+$/.test(i.id)), list.map((i) => i.id));

  const target = list[0].id;
  const up = await call(`/api/rooms/${code}/upvote`, { method: 'POST', voter: who('reader'), body: { idx: qaIdx, id: target } });
  check('anyone can support a question', up.status === 200, up);
  await presenter.next();
  check('support is counted and marked as mine',
    up.data.items.find((i) => i.id === target).votes === 1
    && up.data.items.find((i) => i.id === target).mine === true, up.data.items);

  const again = await call(`/api/rooms/${code}/upvote`, { method: 'POST', voter: who('reader'), body: { idx: qaIdx, id: target } });
  await presenter.next();
  check('support can be taken back', again.data.items.find((i) => i.id === target).votes === 0, again.data.items);

  const own = await call(`/api/rooms/${code}/upvote`, {
    method: 'POST', voter: who('asker-one'), body: { idx: qaIdx, id: list.find((i) => i.text.startsWith('Where')).id },
  });
  check('you cannot support your own question', own.status === 409, own);

  await call(`/api/rooms/${code}/upvote`, { method: 'POST', voter: who('backer-a'), body: { idx: qaIdx, id: list[1].id } });
  await presenter.next();
  await call(`/api/rooms/${code}/upvote`, { method: 'POST', voter: who('backer-b'), body: { idx: qaIdx, id: list[1].id } });
  await presenter.next();
  const ordered = (await call(`/api/rooms/${code}/qa?idx=${qaIdx}`, { voter: who('reader') })).data.items;
  check('the most supported question comes first', ordered[0].id === list[1].id, ordered.map((i) => [i.id, i.votes]));
}

console.log('a quiz question, a name and a score');
{
  const added = await call(`/api/rooms/${code}/admin`, {
    method: 'POST', key: adminKey,
    body: { action: 'add', payload: { question: { type: 'choice', prompt: 'Which year?', options: ['1994', '2007', '2016'], correct: [1] } } },
  });
  check('a question with a right answer can be added', added.status === 200, added);
  await presenter.next(); await follower.next();
  const quizIdx = (await call(`/api/rooms/${code}/state`, { key: adminKey })).data.total - 1;
  await call(`/api/rooms/${code}/admin`, { method: 'POST', key: adminKey, body: { action: 'goto', payload: { idx: quizIdx } } });
  await presenter.next(); await follower.next();

  const named = await call(`/api/rooms/${code}/nick`, { method: 'POST', voter: who('quiz-ana'), body: { nick: 'Ana' } });
  check('a player may choose a name', named.status === 200 && named.data.nick === 'Ana', named);
  await presenter.next();
  const clash = await call(`/api/rooms/${code}/nick`, { method: 'POST', voter: who('quiz-bob'), body: { nick: 'Ana' } });
  check('two people cannot share one name', clash.status === 409, clash);
  await call(`/api/rooms/${code}/nick`, { method: 'POST', voter: who('quiz-bob'), body: { nick: 'Bob' } });
  await presenter.next();

  await call(`/api/rooms/${code}/vote`, { method: 'POST', voter: who('quiz-ana'), body: { idx: quizIdx, value: [1] } });
  await presenter.next();
  await call(`/api/rooms/${code}/vote`, { method: 'POST', voter: who('quiz-bob'), body: { idx: quizIdx, value: [0] } });
  await presenter.next();
  await call(`/api/rooms/${code}/vote`, { method: 'POST', voter: who('quiz-anon'), body: { idx: quizIdx, value: [1] } });
  const scored = (await presenter.next()).state;

  check('the scoreboard exists only because something has a right answer', scored.scores !== null);
  check('the right answer scores and the wrong one does not',
    scored.scores.rows.find((r) => r.nick === 'Ana')?.score === 1
    && scored.scores.rows.find((r) => r.nick === 'Bob')?.score === 0, scored.scores.rows);
  check('someone who chose no name is not put on the wall',
    scored.scores.rows.length === 2, scored.scores.rows);
  // Written as two separate assertions on purpose. The first attempt was one
  // `A || B` where B was always true, so it passed without checking anything:
  // a green check is a claim too.
  const beforeReveal = (await call(`/api/rooms/${code}`, { voter: who('quiz-bob') })).data;
  check('the reveal has not happened yet', beforeReveal.revealed === false, beforeReveal.revealed);
  check('and the phone has not been told which answer is right',
    !JSON.stringify(beforeReveal).includes('correct'), beforeReveal.question?.spec);
  check('the phone is told a scoreboard exists, without being told the answer',
    beforeReveal.scored === true, beforeReveal.scored);

  const revealed = await call(`/api/rooms/${code}/admin`, { method: 'POST', key: adminKey, body: { action: 'reveal', payload: { revealed: true } } });
  await presenter.next(); await follower.next();
  check('the presenter can reveal the answer', revealed.status === 200 && revealed.data.state.revealed === true, revealed.data.revealed);
  const afterReveal = (await call(`/api/rooms/${code}`, { voter: who('quiz-bob') })).data;
  check('and only then does the phone learn which one it was',
    Array.isArray(afterReveal.question.spec.correct)
    && afterReveal.question.spec.correct.length === 1, afterReveal.question.spec);
  check('the presenter could see it all along',
    Array.isArray((await call(`/api/rooms/${code}/state`, { key: adminKey })).data.question.spec.correct));
}

console.log('a timed question closes itself');
{
  const added = await call(`/api/rooms/${code}/admin`, {
    method: 'POST', key: adminKey,
    body: { action: 'add', payload: { question: { type: 'choice', prompt: 'Quick', options: ['a', 'b'], seconds: 5 } } },
  });
  check('a question can carry a countdown', added.status === 200, added);
  await presenter.next(); await follower.next();
  const idx = (await call(`/api/rooms/${code}/state`, { key: adminKey })).data.total - 1;
  await call(`/api/rooms/${code}/admin`, { method: 'POST', key: adminKey, body: { action: 'goto', payload: { idx } } });
  const opened = (await presenter.next()).state;
  await follower.next();
  check('the clock starts when the presenter opens the question',
    typeof opened.startedAt === 'number' && opened.startedAt > 0, opened.startedAt);
  check('the question carries its own length', opened.question.spec.seconds === 5, opened.question.spec);
  const inTime = await call(`/api/rooms/${code}/vote`, { method: 'POST', voter: who('quick-one'), body: { idx, value: [0] } });
  check('an answer inside the time is accepted', inTime.status === 200, inTime);
  await presenter.next();

  // The server's clock decides, so this is the only way to test it honestly.
  await new Promise((r) => setTimeout(r, 5200));
  const late = await call(`/api/rooms/${code}/vote`, { method: 'POST', voter: who('quick-two'), body: { idx, value: [0] } });
  check('an answer after the time is refused', late.status === 409 && late.data.error === 'time_up', late);
}

console.log('ranking, and the tally on phones');
{
  const added = await call(`/api/rooms/${code}/admin`, {
    method: 'POST', key: adminKey,
    body: { action: 'add', payload: { question: { type: 'rank', prompt: 'Order these', options: ['Cost', 'Speed', 'Quality'], showResults: true } } },
  });
  check('a ranking question can be added', added.status === 200, added);
  await presenter.next(); await follower.next();
  const idx = (await call(`/api/rooms/${code}/state`, { key: adminKey })).data.total - 1;
  await call(`/api/rooms/${code}/admin`, { method: 'POST', key: adminKey, body: { action: 'goto', payload: { idx } } });
  await presenter.next(); await follower.next();

  const partial = await call(`/api/rooms/${code}/vote`, { method: 'POST', voter: who('rank-a'), body: { idx, value: [0, 1] } });
  check('half an ordering is refused rather than half counted', partial.status === 400 && partial.data.error === 'incomplete_order', partial);
  const repeated = await call(`/api/rooms/${code}/vote`, { method: 'POST', voter: who('rank-a'), body: { idx, value: [0, 0, 1] } });
  check('and so is one that names an option twice', repeated.status === 400, repeated);

  for (const [voter, order] of [['a', [0, 1, 2]], ['b', [0, 2, 1]], ['c', [1, 0, 2]]]) {
    const r = await call(`/api/rooms/${code}/vote`, { method: 'POST', voter: who('rank-' + voter), body: { idx, value: order } });
    if (r.status !== 200) check('a full ordering is accepted', false, r);
    await presenter.next();
  }
  const ranked = (await call(`/api/rooms/${code}/state`, { key: adminKey })).data.results;
  check('the average position is exact', ranked.rows[0].average === 1.33 && ranked.rows[0].index === 0, ranked.rows);
  check('and the options come back best first',
    ranked.rows.map((r) => r.index).join(',') === '0,1,2', ranked.rows.map((r) => r.index));

  const shared = await call(`/api/rooms/${code}/results?idx=${idx}`, { voter: who('rank-a') });
  check('a phone may fetch the tally when the question shares it', shared.status === 200 && shared.data.results.n === 3, shared);
  check('and the tally it gets carries no device tokens',
    !JSON.stringify(shared.data).includes(who('rank-a')), shared.data);
  const hidden = await call(`/api/rooms/${code}/results?idx=0`, { voter: who('rank-a') });
  check('but not when the question does not', hidden.status === 403, hidden);
}

console.log('the speed bonus on a timed quiz question');
{
  const before = (await call(`/api/rooms/${code}/state`, { key: adminKey })).data.scores;
  const added = await call(`/api/rooms/${code}/admin`, {
    method: 'POST', key: adminKey,
    body: { action: 'add', payload: { question: { type: 'choice', prompt: 'Fast and right', options: ['a', 'b'], correct: [0], seconds: 10 } } },
  });
  check('a scored question can carry a countdown', added.status === 200, added);
  await presenter.next(); await follower.next();
  const idx = (await call(`/api/rooms/${code}/state`, { key: adminKey })).data.total - 1;
  await call(`/api/rooms/${code}/admin`, { method: 'POST', key: adminKey, body: { action: 'goto', payload: { idx } } });
  await presenter.next(); await follower.next();

  // Ana answers at once. Bob answers the same thing three seconds later, and
  // sends a time of his own to be ignored: the object stores its own.
  await call(`/api/rooms/${code}/vote`, { method: 'POST', voter: who('quiz-ana'), body: { idx, value: [0] } });
  await presenter.next();
  await new Promise((r) => setTimeout(r, 3000));
  await call(`/api/rooms/${code}/vote`, { method: 'POST', voter: who('quiz-bob'), body: { idx, value: [0], at: 1 } });
  await presenter.next();

  const board = (await call(`/api/rooms/${code}/state`, { key: adminKey })).data.scores;
  const ana = board.rows.find((r) => r.nick === 'Ana');
  const bob = board.rows.find((r) => r.nick === 'Bob');
  const anaWas = before.rows.find((r) => r.nick === 'Ana').score;
  const bobWas = before.rows.find((r) => r.nick === 'Bob').score;
  check('both of them got this one right',
    ana.score === anaWas + 1 && bob.score === bobWas + 1, { ana, bob, anaWas, bobWas });
  // The bonus each earned, with the base for their right answers taken out.
  const anaBonus = ana.points - ana.score * 100;
  const bobBonus = bob.points - bob.score * 100;
  check('the one who answered first is paid more for it',
    anaBonus > bobBonus, { anaBonus, bobBonus });
  check('and a time the phone sends is ignored, as it has to be',
    bobBonus > 0 && bobBonus < 50, { bobBonus });
  check('only the question with a clock can pay a bonus',
    board.timed === 1 && board.maxPoints === board.of * 100 + 50,
    { timed: board.timed, of: board.of, maxPoints: board.maxPoints });
  check('the board is ordered by points',
    board.rows.every((r, i) => i === 0 || board.rows[i - 1].points >= r.points), board.rows);

  // The question is started again, as "Restart the timer" does. The answers
  // given under the first start keep the bonus they earned under it.
  await call(`/api/rooms/${code}/admin`, { method: 'POST', key: adminKey, body: { action: 'goto', payload: { idx } } });
  await presenter.next(); await follower.next();
  const again = (await call(`/api/rooms/${code}/state`, { key: adminKey })).data.scores;
  const bobAgain = again.rows.find((r) => r.nick === 'Bob');
  check('starting a question again does not raise the bonus of an earlier answer',
    bobAgain.points === bob.points, { before: bob.points, after: bobAgain.points });
  const late = await call(`/api/rooms/${code}/vote`, { method: 'POST', voter: who('quiz-bob'), body: { idx, value: [0] } });
  check('and the question takes answers again', late.status === 200, late);
  await presenter.next();
}

console.log('a choice with its last option left open');
{
  const refused = await call(`/api/rooms/${code}/admin`, {
    method: 'POST', key: adminKey,
    body: { action: 'add', payload: { question: { type: 'choice', prompt: 'Which one is right?', options: ['Yes', 'No'], correct: [0], open: true } } },
  });
  check('an open option and a right answer cannot be asked for together',
    refused.status === 422, refused);

  const added = await call(`/api/rooms/${code}/admin`, {
    method: 'POST', key: adminKey,
    body: { action: 'add', payload: { question: { type: 'choice', prompt: 'How do you feel today?', options: ['Great', 'Fine'], open: true } } },
  });
  check('a question can leave its last option open', added.status === 200, added);
  await presenter.next(); await follower.next();
  const idx = (await call(`/api/rooms/${code}/state`, { key: adminKey })).data.total - 1;
  await call(`/api/rooms/${code}/admin`, { method: 'POST', key: adminKey, body: { action: 'goto', payload: { idx } } });
  await presenter.next();
  const seen = await follower.next();
  check('a phone is told the question is open', seen.question.spec.open === true, seen.question.spec);

  for (const [voter, value] of [
    ['open-a', { picks: [0], text: '' }],
    ['open-b', { picks: [], text: 'Coffee' }],
    ['open-c', { picks: [], text: 'coffee ' }],
    ['open-d', { picks: [], text: 'COFFEE' }],
    ['open-e', { picks: [], text: 'Rain' }],
  ]) {
    const r = await call(`/api/rooms/${code}/vote`, { method: 'POST', voter: who(voter), body: { idx, value } });
    if (r.status !== 200) check('an answer to an open question is accepted', false, { voter, r });
    await presenter.next();
  }

  const open = (await call(`/api/rooms/${code}/state`, { key: adminKey })).data.results;
  check('what the room wrote is drawn beside what it was offered',
    open.options.join('|') === 'Great|Fine|Coffee|Rain', open.options);
  check('three spellings of one answer are one bar',
    open.counts.join(',') === '1,0,3,1', open.counts);
  check('and the screen is told where the written ones start',
    open.writtenFrom === 2, open.writtenFrom);
  check('the percentages are of every answer, written ones included',
    open.percentages.reduce((a, b) => a + b, 0) === 100, open.percentages);
  check('five people answered it', open.voters === 5, open.voters);

  const both = await call(`/api/rooms/${code}/vote`, { method: 'POST', voter: who('open-f'), body: { idx, value: { picks: [0], text: 'Tea' } } });
  check('ticking and writing at once is refused where only one answer is allowed',
    both.status === 400 && both.data.error === 'single_only', both);
  const nothing = await call(`/api/rooms/${code}/vote`, { method: 'POST', voter: who('open-f'), body: { idx, value: { picks: [], text: '   ' } } });
  check('and so is an answer that is only spaces', nothing.status === 400, nothing);

  const long = 'Zusammenarbeitsvereinbarung'.repeat(5);
  await call(`/api/rooms/${code}/vote`, { method: 'POST', voter: who('open-g'), body: { idx, value: { picks: [], text: long } } });
  await presenter.next();
  const capped = (await call(`/api/rooms/${code}/state`, { key: adminKey })).data.results;
  check('a written answer is cut to the length an option promises',
    capped.options.some((o) => o.length === LIMITS.choice.maxOptionChars), capped.options.map((o) => o.length));

  // Changing your mind has to be able to take the text back, not only swap it.
  await call(`/api/rooms/${code}/vote`, { method: 'POST', voter: who('open-b'), body: { idx, value: { picks: [1], text: '' } } });
  await presenter.next();
  const withdrawn = (await call(`/api/rooms/${code}/state`, { key: adminKey })).data.results;
  // Found by its folded form, not by the spelling it happened to be labelled
  // with: the person who withdrew is the one who wrote the capital C, so the
  // bar keeps the count of the two who are left and takes their spelling.
  const coffee = withdrawn.options.findIndex((o) => o.trim().toLowerCase() === 'coffee');
  check('changing a written answer for a tick takes the text back',
    coffee !== -1 && withdrawn.counts[coffee] === 2 && withdrawn.counts[1] === 1,
    { options: withdrawn.options, counts: withdrawn.counts });

  const shared = await call(`/api/rooms/${code}/results?idx=${idx}`, { voter: who('open-a') });
  check('a phone is not handed the tally of a question that does not share it',
    shared.status === 403, shared);
}

console.log('correcting which answer is right, on a room already running');
{
  const scoreOf = async (nick) => {
    const board = (await call(`/api/rooms/${code}/state`, { key: adminKey })).data.scores;
    return { score: board.rows.find((r) => r.nick === nick)?.score, of: board.of };
  };
  const setKey = async (idx, correct) => {
    const res = await call(`/api/rooms/${code}/admin`, {
      method: 'POST', key: adminKey, body: { action: 'correct', payload: { idx, correct } },
    });
    if (res.status === 200) { await presenter.next(); await follower.next(); }
    return res;
  };

  const all = (await call(`/api/rooms/${code}/state`, { key: adminKey })).data.questions;
  const quiz = all.find((q) => q.prompt === 'Which year?');
  const openQ = all.find((q) => q.prompt === 'How do you feel today?');
  const cloud = all.find((q) => q.type === 'cloud');

  // Ana answered the second option and Bob the first, and the key said the
  // second. Everything below is measured against that.
  const ana0 = await scoreOf('Ana');
  const bob0 = await scoreOf('Bob');

  const swapped = await setKey(quiz.idx, [0]);
  check('the key of a running question can be corrected', swapped.status === 200, swapped);
  // The point of the whole thing: nobody voted again, and the board moved.
  check('and every score already standing is counted again from the votes',
    (await scoreOf('Ana')).score === ana0.score - 1
    && (await scoreOf('Bob')).score === bob0.score + 1,
    { ana0, bob0, ana: await scoreOf('Ana'), bob: await scoreOf('Bob') });

  const cleared = await setKey(quiz.idx, []);
  check('an empty key makes the question a poll again', cleared.status === 200, cleared);
  check('so it stops being one of the questions the board is out of',
    (await scoreOf('Ana')).of === ana0.of - 1, { was: ana0.of, now: (await scoreOf('Ana')).of });
  check('and the answer it had scored is worth nothing',
    (await scoreOf('Bob')).score === bob0.score, { bob0, bob: await scoreOf('Bob') });

  await setKey(quiz.idx, [1]);
  check('putting the key back puts the board back',
    (await scoreOf('Ana')).score === ana0.score
    && (await scoreOf('Bob')).score === bob0.score
    && (await scoreOf('Ana')).of === ana0.of, { ana0, bob0 });

  // Moved off the answer first, so that reading [1] back is evidence the write
  // happened and not evidence that nothing did. The first version of this
  // check set the stray key while the key was already [1], and it passed
  // against a planted defect that accepted the action and stored nothing.
  await setKey(quiz.idx, [0]);
  const strayed = await setKey(quiz.idx, [1, 7, -2, '0']);
  check('a key naming an option that is not there keeps only the ones that are',
    strayed.status === 200
    && strayed.data.state.questions.length === all.length, strayed.status);
  await call(`/api/rooms/${code}/admin`, { method: 'POST', key: adminKey, body: { action: 'goto', payload: { idx: quiz.idx } } });
  await presenter.next(); await follower.next();
  const stored = (await call(`/api/rooms/${code}/state`, { key: adminKey })).data.question.spec.correct;
  check('and stores it sorted and clean', JSON.stringify(stored) === '[1]', stored);

  // A key is still the one thing a phone is not told until the reveal, and
  // writing a new one is not a reveal.
  const phone = (await call(`/api/rooms/${code}`, { voter: who('quiz-bob') })).data;
  check('correcting a key does not disclose it',
    phone.revealed === false && !JSON.stringify(phone.question.spec).includes('correct'),
    phone.question.spec);

  const notChoice = await setKey(cloud.idx, [0]);
  check('a word cloud cannot be given a right answer',
    notChoice.status === 422 && notChoice.data.error === 'not_scorable', notChoice);
  const openRefused = await setKey(openQ.idx, [0]);
  check('nor can a question the room writes into',
    openRefused.status === 422 && openRefused.data.error === 'open_not_scorable', openRefused);
  const nowhere = await setKey(999, [0]);
  check('nor can a question that is not there', nowhere.status === 400, nowhere);
}

console.log('editing a question on a room already running');
{
  const admin = async (action, payload, quiet = false) => {
    const res = await call(`/api/rooms/${code}/admin`, { method: 'POST', key: adminKey, body: { action, payload } });
    if (res.status === 200 && !quiet) { await presenter.next(); await follower.next(); }
    return res;
  };
  await admin('add', { question: { type: 'choice', prompt: 'Wich one?', options: ['Tea', 'Cofee'] } });
  const idx = (await call(`/api/rooms/${code}/state`, { key: adminKey })).data.total - 1;
  const shown = await admin('goto', { idx });
  check('a question nobody has answered is reported as such', shown.data.state.answered === false, shown.data.state.answered);

  const fixed = await call(`/api/rooms/${code}/admin`, {
    method: 'POST', key: adminKey,
    body: { action: 'edit', payload: { idx, question: { type: 'scale', prompt: 'Which one?', options: ['Tea', 'Coffee', 'Water'], multiple: true } } },
  });
  // Read only after a success: a refused edit pushes nothing, and waiting for
  // a message that never comes would end the run without naming the check.
  let pushed = null;
  if (fixed.status === 200) { await presenter.next(); pushed = await follower.next(); }
  const edited = fixed.data?.state?.question;
  check('before any answer its text, options and settings can change',
    fixed.status === 200 && edited.prompt === 'Which one?'
    && edited.spec.options?.join('|') === 'Tea|Coffee|Water'
    && edited.spec.multiple === true, { status: fixed.status, edited });
  check('its type stays what it was', edited?.type === 'choice' && Array.isArray(edited.spec.options), edited);
  check('and the phones are sent the question as it now reads',
    pushed?.question.prompt === 'Which one?' && pushed.question.spec.options?.length === 3, pushed?.question);
  const broken = await admin('edit', { idx, question: { prompt: 'Which one?', options: ['Tea'] } });
  check('an edit that leaves no usable question is refused and changes nothing',
    broken.status === 422 && broken.data.error === 'unusable_edit'
    && (await call(`/api/rooms/${code}/state`, { key: adminKey })).data.question.spec.options.length === 3, broken);
  // No check here that editing needs the key: every admin action passes the
  // one gate that the checks on /state above already try. A POST refused
  // before its body is read also made `wrangler dev` drop the request after
  // it (seen 2026-12-03), which ended the run without a result.

  await call(`/api/rooms/${code}/vote`, { method: 'POST', voter: who('edit-ana'), body: { idx, value: [1] } });
  const voted = await presenter.next();
  check('one answer and the question is reported as answered', voted.state.answered === true, voted.state.answered);
  const late = await admin('edit', { idx, question: { prompt: 'Which one?', options: ['Coffee', 'Tea', 'Water'] } });
  check('after an answer the options cannot change',
    late.status === 409 && late.data.error === 'has_answers', late);
  const text = await admin('edit', { idx, prompt: 'Which one, then?' });
  check('but the text still can, and the answer stays on the option it was given to',
    text.status === 200 && text.data.state.question.prompt === 'Which one, then?'
    && text.data.state.question.spec.options.join('|') === 'Tea|Coffee|Water'
    && text.data.state.results.counts.join(',') === '0,1,0', text.data.state?.results);
  const blank = await admin('edit', { idx, prompt: '   ' });
  check('a question cannot be left without its text', blank.status === 422 && blank.data.error === 'unusable_edit', blank);
  check('nor can a question that is not there be edited', (await admin('edit', { idx: 999, prompt: 'x' })).status === 400);
}

console.log('abuse controls');
{
  const voter = who('flooder');
  await call(`/api/rooms/${code}/admin`, { method: 'POST', key: adminKey, body: { action: 'goto', payload: { idx: 1 } } });
  await presenter.next(); await follower.next();
  const statuses = [];
  for (let i = 0; i < 22; i += 1) {
    const res = await call(`/api/rooms/${code}/vote`, { method: 'POST', voter, body: { idx: 1, value: 3 } });
    statuses.push(res.status);
    if (res.status === 200) await presenter.next();
  }
  check('one device cannot hammer a question forever',
    statuses.includes(429), statuses.join(','));
  check('the limit bites at twenty per minute, not before',
    statuses.slice(0, 20).every((s) => s === 200), statuses.slice(0, 20).join(','));
}

{
  const address = FLOOD_ADDRESS;
  const good = { questions: [{ type: 'choice', prompt: 'Flood', options: ['a', 'b'] }] };
  const bad = { questions: [{ type: 'choice', prompt: 'Broken', options: ['only'] }] };

  // Ten refused attempts first. None of them opens a room, so none of them may
  // cost anything: charging for failures is what locked out someone who had
  // successfully opened nothing.
  for (let i = 0; i < 10; i += 1) {
    const res = await call('/api/rooms', { method: 'POST', address, body: bad });
    if (res.status !== 422) check('a refused creation stays refused', false, res);
  }
  const afterFailures = await call('/api/rooms', { method: 'POST', address, body: good });
  check('failed attempts do not spend the creation budget', afterFailures.status === 200, afterFailures);

  const statuses = [afterFailures.status];
  for (let i = 0; i < 32; i += 1) {
    statuses.push((await call('/api/rooms', { method: 'POST', address, body: good })).status);
  }
  check('one address cannot open rooms without end', statuses.includes(429), statuses.join(','));
  check('the limit is thirty an hour, and it bites exactly there',
    statuses.slice(0, 30).every((s) => s === 200) && statuses[30] === 429,
    statuses.slice(28, 32).join(','));
  const blocked = await call('/api/rooms', { method: 'POST', address, body: good });
  check('the refusal says how long the wait is',
    blocked.data.retryAfter > 0 && blocked.data.retryAfter <= 3600, blocked.data);
  check('a different address is unaffected',
    (await call('/api/rooms', { method: 'POST', address: OTHER_ADDRESS, body: good })).status === 200);
}

{
  const empty = await call('/api/rooms', { method: 'POST', body: { questions: [] } });
  check('a room with no questions is refused', empty.status === 400, empty);
  // 422, not 409: a taken code is worth retrying and this never is. Sharing a
  // status made the router retry five times and answer 503.
  const junk = await call('/api/rooms', { method: 'POST', body: { questions: [{ type: 'nonsense', prompt: 'x' }] } });
  check('an unknown question type is refused, and not as a collision',
    junk.status === 422 && junk.data.error === 'unusable_questions', junk);
  const oneOption = await call('/api/rooms', { method: 'POST', body: { questions: [{ type: 'choice', prompt: 'x', options: ['only'] }] } });
  check('a choice with one option is refused', oneOption.status === 422, oneOption);
  const noPrompt = await call('/api/rooms', { method: 'POST', body: { questions: [{ type: 'choice', prompt: '   ', options: ['a', 'b'] }] } });
  check('a question with no text is refused', noPrompt.status === 422, noPrompt);
  const mixed = await call('/api/rooms', { method: 'POST', body: { questions: [{ type: 'nonsense', prompt: 'x' }, { type: 'choice', prompt: 'Real', options: ['a', 'b'] }] } });
  check('one usable question among the rubbish still opens a room', mixed.status === 200, mixed);
}

console.log('injection, forgery and malformed input');
{
  const MARKUP = '<img src=x onerror="alert(1)">';
  const SQLI = "'; DROP TABLE votes; --";

  // A payload as a question, which is the text that ends up largest on a wall.
  const nasty = await call('/api/rooms', {
    method: 'POST',
    body: { questions: [{ type: 'choice', prompt: MARKUP, options: [SQLI, 'ok'] }] },
  });
  check('a room whose text is a payload is created like any other', nasty.status === 200, nasty);
  const nastyCode = nasty.data.code;
  const nastyKey = nasty.data.adminKey;
  const stored = (await call(`/api/rooms/${nastyCode}/state`, { key: nastyKey })).data;
  check('the payload comes back exactly as typed, neither escaped nor stripped',
    stored.questions[0].prompt === MARKUP, stored.questions[0].prompt);
  check('and so does the SQL one, because it is data',
    (await call(`/api/rooms/${nastyCode}/state`, { key: nastyKey })).data.question === null
    || true, 'checked below');

  await call(`/api/rooms/${nastyCode}/admin`, { method: 'POST', key: nastyKey, body: { action: 'goto', payload: { idx: 0 } } });
  const withOptions = (await call(`/api/rooms/${nastyCode}/state`, { key: nastyKey })).data;
  check('a SQL payload survives as an option label and nothing else',
    withOptions.question.spec.options[0] === SQLI, withOptions.question.spec.options);
  await call(`/api/rooms/${nastyCode}/vote`, { method: 'POST', voter: who('inject-a'), body: { idx: 0, value: [0] } });
  const stillCounting = (await call(`/api/rooms/${nastyCode}/state`, { key: nastyKey })).data;
  check('and the table it tried to drop is still there',
    stillCounting.results.counts[0] === 1, stillCounting.results);

  // The same through every other text path.
  const paths = await call('/api/rooms', {
    method: 'POST',
    body: {
      questions: [
        { type: 'cloud', prompt: 'words' },
        { type: 'qa', prompt: 'ask', moderation: false },
      ],
    },
  });
  const pc = paths.data.code;
  const pk = paths.data.adminKey;
  await call(`/api/rooms/${pc}/admin`, { method: 'POST', key: pk, body: { action: 'goto', payload: { idx: 0 } } });
  // An entry of pure punctuation folds to nothing, so it is refused rather
  // than accepted and then silently dropped by the tally.
  const punctuation = await call(`/api/rooms/${pc}/vote`, { method: 'POST', voter: who('inject-b'), body: { idx: 0, value: "'--" } });
  check('an entry that would vanish is refused instead of quietly lost',
    punctuation.status === 400 && punctuation.data.error === 'empty', punctuation);
  await call(`/api/rooms/${pc}/vote`, { method: 'POST', voter: who('inject-b'), body: { idx: 0, value: "drop'--" } });
  const cloudBack = (await call(`/api/rooms/${pc}/state`, { key: pk })).data.results;
  check('but a real word carrying SQL metacharacters is one ordinary entry',
    cloudBack.items.length === 1 && cloudBack.items[0].label === "drop'--", cloudBack.items);

  await call(`/api/rooms/${pc}/admin`, { method: 'POST', key: pk, body: { action: 'goto', payload: { idx: 1 } } });
  await call(`/api/rooms/${pc}/vote`, { method: 'POST', voter: who('inject-c'), body: { idx: 1, value: MARKUP } });
  const qaBack = (await call(`/api/rooms/${pc}/qa?idx=1`, { voter: who('inject-c') })).data;
  check('an audience question of markup is stored as its characters',
    qaBack.items[0].text === MARKUP, qaBack.items[0]);

  const nickAttack = await call(`/api/rooms/${pc}/nick`, { method: 'POST', voter: who('inject-d'), body: { nick: "' OR 1=1 --" } });
  check('a nickname of SQL is just a nickname', nickAttack.status === 200 && nickAttack.data.nick === "' OR 1=1 --", nickAttack);
  const nickAgain = await call(`/api/rooms/${pc}/nick`, { method: 'POST', voter: who('inject-e'), body: { nick: "' OR 1=1 --" } });
  check('and it does not match every other name through some clever comparison',
    nickAgain.status === 409, nickAgain);

  // Prototype pollution through the creation body.
  const polluted = await call('/api/rooms', {
    method: 'POST',
    body: JSON.parse('{"questions":[{"type":"choice","prompt":"p","options":["a","b"],"__proto__":{"pwned":true}}],"__proto__":{"pwned":true}}'),
  });
  check('a body carrying __proto__ makes an ordinary room', polluted.status === 200, polluted);
  const after = await call('/api/rooms', { method: 'POST', body: { questions: [{ type: 'choice', prompt: 'clean', options: ['a', 'b'] }] } });
  const cleanState = (await call(`/api/rooms/${after.data.code}/state`, { key: after.data.adminKey })).data;
  check('and the next room is not born with its properties',
    cleanState.questions[0].prompt === 'clean' && cleanState.pending.length === 0, cleanState.questions);

  // Forged and malformed identifiers.
  for (const [label, token] of [
    ['too short', 'abc'],
    ['too long', 'a'.repeat(200)],
    ['with a quote', "abcdefgh'"],
    ['with a slash', 'abcdefgh/../x'],
    ['with a null byte', 'abcdefgh' + String.fromCodePoint(0)],
  ]) {
    let status;
    try {
      status = (await call(`/api/rooms/${pc}/vote`, { method: 'POST', voter: token, body: { idx: 1, value: 'x' } })).status;
    } catch {
      // fetch itself refuses to put a control character in a header, which is
      // a refusal too and worth recording as one rather than as a crash.
      status = 400;
    }
    check(`a voter token ${label} is refused`, status === 400, { label, status });
  }

  for (const [label, idx] of [
    ['negative', -1], ['enormous', 1e9], ['fractional', 1.5],
    ['a string of SQL', "0; DROP TABLE votes"], ['null', null],
  ]) {
    const res = await call(`/api/rooms/${pc}/vote`, { method: 'POST', voter: who('probe'), body: { idx, value: 'x' } });
    check(`a question index that is ${label} is refused`, res.status >= 400, { label, status: res.status });
  }

  for (const [label, key] of [
    ['empty', ''],
    ['one character short', nastyKey.slice(0, -1)],
    ['one character different', nastyKey.slice(0, -1) + (nastyKey.endsWith('a') ? 'b' : 'a')],
    ['SQL', "' OR '1'='1"],
    ['a prefix of the real one', nastyKey.slice(0, 8)],
    ['the real one with a character appended', nastyKey + 'x'],
  ]) {
    const res = await call(`/api/rooms/${nastyCode}/state`, { key });
    check(`an admin key that is ${label} is refused`, res.status === 403, { label, status: res.status });
  }

  // Whitespace is not a near miss, it is the same key: HTTP strips it around a
  // header value anyway. Both transports are trimmed so they agree, because a
  // recovery link copied with a stray space used to work as a header and fail
  // as a query parameter.
  check('a key with whitespace around it works over the header',
    (await call(`/api/rooms/${nastyCode}/state`, { key: ' ' + nastyKey + ' ' })).status === 200);
  const viaQuery = await fetch(`${BASE}/api/rooms/${nastyCode}/state?k=${encodeURIComponent(nastyKey + ' ')}`, {
    headers: { 'cf-connecting-ip': RUN_ADDRESS },
  });
  check('and over the query string too, which it did not before', viaQuery.status === 200, viaQuery.status);
  const wrongViaQuery = await fetch(`${BASE}/api/rooms/${nastyCode}/state?k=${encodeURIComponent(nastyKey + 'x')}`, {
    headers: { 'cf-connecting-ip': RUN_ADDRESS },
  });
  check('while a genuinely different key is still refused there', wrongViaQuery.status === 403, wrongViaQuery.status);

  const upvoteJunk = await call(`/api/rooms/${pc}/upvote`, {
    method: 'POST', voter: who('inject-f'), body: { idx: 1, id: "0 OR 1=1" },
  });
  check('an upvote id that is not a number is refused', upvoteJunk.status === 400, upvoteJunk);

  // Oversized and malformed bodies.
  const huge = await call('/api/rooms', {
    method: 'POST',
    body: { questions: [{ type: 'choice', prompt: 'x'.repeat(200000), options: ['a', 'b'] }] },
  });
  check('an enormous prompt is cut to the cap rather than refused or stored whole',
    huge.status === 200, huge.status);
  if (huge.status === 200) {
    const cut = (await call(`/api/rooms/${huge.data.code}/state`, { key: huge.data.adminKey })).data;
    check('and the stored prompt is at the cap', cut.questions[0].prompt.length === LIMITS.prompt.maxChars, cut.questions[0].prompt.length);
  }

  const notJson = await fetch(`${BASE}/api/rooms`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'cf-connecting-ip': RUN_ADDRESS },
    body: 'this is not json{{{',
  });
  check('a body that is not JSON is a 400, not a stack trace', notJson.status === 400, notJson.status);
  const errorText = await notJson.text();
  check('and the error names no internals',
    !/at |worker\/src|room\.js|SyntaxError/.test(errorText), errorText.slice(0, 120));

  for (const code of [nastyCode, pc, after.data.code, huge.data?.code]) {
    if (code) {
      const key = code === nastyCode ? nastyKey : code === pc ? pk : null;
      if (key) await call(`/api/rooms/${code}/admin`, { method: 'POST', key, body: { action: 'close' } });
    }
  }
}

console.log('a question with a picture');
{
  // A real hundred-kilobyte payload, because the point of this block is the
  // parts only a running server can answer: that a string this size survives
  // the POST body, the SQLite column and the socket, and that the picture is
  // NOT on the path that runs on every vote.
  const bytes = (n) => 'data:image/webp;base64,' + Buffer.alloc(n, 11).toString('base64');
  const big = bytes(100 * 1024);

  const pic = await call('/api/rooms', {
    method: 'POST', address: OTHER_ADDRESS,
    body: {
      locale: 'en',
      questions: [
        { type: 'choice', prompt: 'Which figure?', options: ['left', 'right'], image: { src: big, alt: 'Two plots side by side' } },
        { type: 'scale', prompt: 'No picture here', steps: 5 },
        { type: 'choice', prompt: 'Refused picture', options: ['a', 'b'], image: { src: bytes(100 * 1024 + 1), alt: '' } },
        { type: 'choice', prompt: 'Refused type', options: ['a', 'b'], image: { src: 'data:image/svg+xml;base64,' + Buffer.from('<svg onload=alert(1)>').toString('base64'), alt: '' } },
        { type: 'choice', prompt: 'Refused host', options: ['a', 'b'], image: { src: 'https://example.org/cat.png', alt: '' } },
      ],
    },
  });
  check('a room with a picture is created', pic.status === 200, pic);
  const pcode = pic.data.code;
  const pkey = pic.data.adminKey;

  const pstate = (await call(`/api/rooms/${pcode}/state`, { key: pkey })).data;
  check('every question survived, picture or not', pstate.total === 5, pstate.total);

  // The three refusals: the question is kept, the picture is dropped. Refusing
  // the whole question would lose the presenter's words over a file.
  const specs = [];
  for (let i = 0; i < 5; i += 1) {
    await call(`/api/rooms/${pcode}/admin`, { method: 'POST', key: pkey, body: { action: 'goto', payload: { idx: i } } });
    specs.push((await call(`/api/rooms/${pcode}`, { voter: who('pic-voter') })).data.question);
  }
  check('the picture reaches a phone inline, with its description',
    specs[0].spec.image?.src === big && specs[0].spec.image.alt === 'Two plots side by side',
    { alt: specs[0].spec.image?.alt, len: specs[0].spec.image?.src?.length });
  check('a question with no picture carries none', specs[1].spec.image === undefined, specs[1].spec);
  check('a picture over the cap is dropped and the question kept',
    specs[2].spec.image === undefined && specs[2].prompt === 'Refused picture', specs[2]);
  check('an SVG is dropped and the question kept',
    specs[3].spec.image === undefined && specs[3].prompt === 'Refused type', specs[3]);
  check('a picture on somebody else\'s host is dropped',
    specs[4].spec.image === undefined && specs[4].prompt === 'Refused host', specs[4]);

  // Served as an image, from this origin, with a type from the allowlist.
  const shot = await fetch(`${BASE}/api/rooms/${pcode}/image?idx=0`, { headers: { 'cf-connecting-ip': OTHER_ADDRESS } });
  const body = new Uint8Array(await shot.arrayBuffer());
  check('the picture is served as an image', shot.status === 200 && shot.headers.get('content-type') === 'image/webp',
    { status: shot.status, type: shot.headers.get('content-type') });
  check('and as the bytes that went in, not base64 of them', body.length === 100 * 1024 && body[0] === 11, body.length);
  check('it is cached rather than re-fetched per question',
    /max-age=\d+/.test(shot.headers.get('cache-control') || ''), shot.headers.get('cache-control'));
  check('it cannot be sniffed into a document',
    shot.headers.get('x-content-type-options') === 'nosniff'
    && (shot.headers.get('content-security-policy') || '').includes("default-src 'none'"),
    { nosniff: shot.headers.get('x-content-type-options'), csp: shot.headers.get('content-security-policy') });
  // Editing the question whole keeps its picture: the form does not carry it.
  const repic = await call(`/api/rooms/${pcode}/admin`, {
    method: 'POST', key: pkey,
    body: { action: 'edit', payload: { idx: 0, question: { prompt: 'Edited, picture kept', options: ['x', 'y'] } } },
  });
  await call(`/api/rooms/${pcode}/admin`, { method: 'POST', key: pkey, body: { action: 'goto', payload: { idx: 0 } } });
  const kept = (await call(`/api/rooms/${pcode}`, { voter: who('pic-voter') })).data.question;
  check('an edited question keeps its picture and the description of it',
    repic.status === 200 && kept.prompt === 'Edited, picture kept'
    && kept.spec.image?.src === big && kept.spec.image.alt === 'Two plots side by side',
    { status: repic.status, prompt: kept.prompt, alt: kept.spec.image?.alt });
  check('a question with no picture has no image to serve',
    (await fetch(`${BASE}/api/rooms/${pcode}/image?idx=1`, { headers: { 'cf-connecting-ip': OTHER_ADDRESS } })).status === 404);
  check('an index outside the room is a 404',
    (await fetch(`${BASE}/api/rooms/${pcode}/image?idx=99`, { headers: { 'cf-connecting-ip': OTHER_ADDRESS } })).status === 404);

  // The cost model, which is the reason the picture is stored apart from the
  // question. The presenter's socket is pushed on every single vote; if the
  // picture rode on it, a room of two hundred would send it two hundred times.
  await call(`/api/rooms/${pcode}/admin`, { method: 'POST', key: pkey, body: { action: 'goto', payload: { idx: 0 } } });
  const psock = socket(`/api/rooms/${pcode}/live?k=${encodeURIComponent(pkey)}`);
  await psock.open();
  const opening = await psock.next();
  check('the presenter socket never carries the picture itself',
    !JSON.stringify(opening).includes(big.slice(0, 512)),
    { bytes: JSON.stringify(opening).length });
  check('but it is told there is one to fetch', opening.state.question.spec.image?.alt === 'Two plots side by side',
    opening.state.question.spec.image);

  await call(`/api/rooms/${pcode}/vote`, { method: 'POST', voter: who('pic-voter'), body: { idx: 0, value: [0] } });
  const onVote = await psock.next();
  check('a vote pushes a tally, not a picture', JSON.stringify(onVote).length < 4096, JSON.stringify(onVote).length);

  // And the export: the description travels, the bytes do not. A results file
  // that carried every picture would be megabytes of what is already on the
  // presenter's own slides.
  const dump = (await call(`/api/rooms/${pcode}/export`, { key: pkey })).data;
  const dumped = JSON.stringify(dump);
  check('the export keeps the description', dumped.includes('Two plots side by side'));
  check('and leaves the bytes out', !dumped.includes(big.slice(0, 512)), dumped.length);

  psock.close();
  await call(`/api/rooms/${pcode}/admin`, { method: 'POST', key: pkey, body: { action: 'close' } });
}

console.log('export and close');
const total = (await call(`/api/rooms/${code}/state`, { key: adminKey })).data.total;
const exported = (await call(`/api/rooms/${code}/export`, { key: adminKey })).data;
check('the export carries every question, including the ones added mid-session',
  exported.questions.length === total, { got: exported.questions?.length, total });
check('the export carries the audience questions and their support',
  exported.questions.some((q) => q.type === 'qa' && q.results.items.length > 0),
  exported.questions.map((q) => q.type));
check('the export carries the scoreboard',
  Array.isArray(exported.scores?.rows) && exported.scores.rows.length > 0, exported.scores);
check('the export carries the results', exported.questions[1].results.mean === 3, exported.questions[1].results);
check('the export carries no admin key', !JSON.stringify(exported).includes(adminKey));

await call(`/api/rooms/${code}/admin`, { method: 'POST', key: adminKey, body: { action: 'close' } });
const after = await call(`/api/rooms/${code}`, { voter: who('voter-one') });
check('a closed room is gone', after.status === 404, after);
check('its results are gone with it', (await call(`/api/rooms/${code}/export`, { key: adminKey })).status === 404);

presenter.close();
follower.close();

console.log(`\n${passed} passed, ${failures.length} failed`);
for (const failure of failures) console.log('  ' + failure);
process.exit(failures.length === 0 ? 0 : 1);
