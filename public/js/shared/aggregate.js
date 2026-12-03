// Turning raw votes into what the projector shows. Pure functions with no
// storage and no DOM, so the Worker, the browser and the tests all run the
// same code and the numbers on screen are the numbers under test.

import { cloudKey } from './sanitize.js?v=5';

/**
 * Whole percentages that sum to exactly 100, by largest remainder.
 *
 * Rounding each share independently is the obvious approach and it is wrong:
 * three equal shares round to 33/33/33 and the projected total reads 99, which
 * someone in the room always notices. Largest remainder hands the leftover
 * points to the shares that lost the most in rounding.
 *
 * Ties go to the lower index, so the order of the options decides and the
 * result is stable between renders. With no votes every share is 0.
 */
export function percentages(counts) {
  const total = counts.reduce((a, b) => a + b, 0);
  if (total === 0) return counts.map(() => 0);
  const exact = counts.map((c) => (c * 100) / total);
  const floors = exact.map(Math.floor);
  let remaining = 100 - floors.reduce((a, b) => a + b, 0);
  const order = exact
    .map((value, i) => ({ i, rest: value - Math.floor(value) }))
    .sort((a, b) => b.rest - a.rest || a.i - b.i);
  const out = floors.slice();
  for (let k = 0; k < order.length && remaining > 0; k += 1) {
    out[order[k].i] += 1;
    remaining -= 1;
  }
  return out;
}

/**
 * Multiple choice. `votes` are arrays of option indices, so the same shape
 * carries single and multiple selection.
 *
 * `voters` counts people and `responses` counts selections; with multiple
 * selection allowed the two differ, and percentages are of responses, which is
 * the only reading under which the bars add up.
 */
export function tallyChoice(votes, optionCount) {
  const counts = new Array(optionCount).fill(0);
  let responses = 0;
  for (const picks of votes) {
    for (const idx of picks) {
      if (Number.isInteger(idx) && idx >= 0 && idx < optionCount) {
        counts[idx] += 1;
        responses += 1;
      }
    }
  }
  return { counts, percentages: percentages(counts), voters: votes.length, responses };
}

/**
 * Rating scale over steps 1..steps.
 *
 * Mean is rounded to two decimals for display; median is the lower of the two
 * middle values on an even count, rather than their average, because a scale
 * is ordinal and 3.5 is not one of the answers anyone could give.
 */
export function tallyScale(votes, steps) {
  const valid = votes.filter((v) => Number.isInteger(v) && v >= 1 && v <= steps);
  const histogram = new Array(steps).fill(0);
  for (const v of valid) histogram[v - 1] += 1;
  if (valid.length === 0) {
    return { histogram, n: 0, mean: null, median: null };
  }
  const sum = valid.reduce((a, b) => a + b, 0);
  const sorted = valid.slice().sort((a, b) => a - b);
  return {
    histogram,
    n: valid.length,
    mean: Math.round((sum / valid.length) * 100) / 100,
    median: sorted[Math.floor((sorted.length - 1) / 2)],
  };
}

/**
 * Word cloud. Entries merge on their folded key; the label shown is the
 * spelling the most people actually typed, with ties broken by first arrival,
 * so a room that writes "FAIR" eleven times and "fair" once sees "FAIR".
 *
 * Sorted by count then by key, never by insertion, so two clients rendering
 * the same data draw the same cloud.
 */
export function tallyCloud(entries) {
  const groups = new Map();
  for (const raw of entries) {
    const key = cloudKey(raw);
    if (key === '') continue;
    let g = groups.get(key);
    if (!g) {
      g = { key, count: 0, spellings: new Map() };
      groups.set(key, g);
    }
    g.count += 1;
    g.spellings.set(raw, (g.spellings.get(raw) || 0) + 1);
  }
  const items = [];
  for (const g of groups.values()) {
    let label = null;
    let best = -1;
    for (const [spelling, n] of g.spellings) {
      if (n > best) {
        best = n;
        label = spelling;
      }
    }
    items.push({ key: g.key, label, count: g.count });
  }
  items.sort((a, b) => b.count - a.count || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  return { items, total: items.reduce((a, b) => a + b.count, 0) };
}

/**
 * The open option on a multiple choice: what the room wrote for itself.
 *
 * Folding is the word cloud's, exactly, and for the same reason: "coffee",
 * "Coffee" and "coffee " are one answer with three spellings, and three bars
 * saying the same word is a chart that misreads its own room. The label shown
 * is the spelling most people typed.
 *
 * The list is then cut to `max`, because this tally is pushed to the presenter
 * on every vote and the fixed options bound it at eight. What is cut is not
 * thrown away: `more` says how many distinct answers are past the cap and
 * `moreAnswers` how many people they are, so the screen can say so and the
 * export can carry all of them.
 */
export function tallyWritten(texts, max) {
  const { items, total } = tallyCloud(texts);
  const keep = Math.max(0, max);
  const rest = items.slice(keep);
  return {
    items: items.slice(0, keep),
    more: rest.length,
    moreAnswers: rest.reduce((a, b) => a + b.count, 0),
    total,
  };
}

/**
 * Ranking. Each vote is a full ordering of the options, so the result is the
 * average position each one was put in: lower is better, and 1.0 would mean
 * every single person put it first.
 *
 * Ties break on the number of first places and then on the option's own order,
 * so the board is stable between renders rather than swapping two equal rows
 * every time a vote lands.
 *
 * Incomplete or malformed orderings are discarded whole rather than partially
 * counted: half an ordering is not a weaker opinion, it is a different one.
 */
export function tallyRank(votes, optionCount) {
  const sums = new Array(optionCount).fill(0);
  const firsts = new Array(optionCount).fill(0);
  let n = 0;

  for (const order of votes) {
    if (!Array.isArray(order) || order.length !== optionCount) continue;
    const seen = new Set(order.filter((i) => Number.isInteger(i) && i >= 0 && i < optionCount));
    if (seen.size !== optionCount) continue;
    order.forEach((option, position) => {
      sums[option] += position + 1;
      if (position === 0) firsts[option] += 1;
    });
    n += 1;
  }

  const rows = sums.map((sum, index) => ({
    index,
    firsts: firsts[index],
    average: n === 0 ? null : Math.round((sum / n) * 100) / 100,
  }));
  rows.sort((a, b) => {
    if (a.average === null || b.average === null) return a.index - b.index;
    return a.average - b.average || b.firsts - a.firsts || a.index - b.index;
  });
  return { rows, n };
}

/**
 * Which options are right, as the room will store them.
 *
 * Two places need this and they must agree: a question being written, and the
 * key of a question already running being corrected. A vote is a set of option
 * indices and the key is read beside it rather than stored with it, so a key
 * that disagreed with itself between those two paths would silently rescore
 * answers that were never re-cast.
 *
 * Out-of-range entries are dropped rather than refused. The caller knows how
 * many options there are and a key naming an option that is not there says
 * nothing; an empty result is the honest reading of it, and an empty key is
 * what makes a question a poll again.
 */
export function answerKey(value, optionCount) {
  return [...new Set((Array.isArray(value) ? value : [])
    .filter((i) => Number.isInteger(i) && i >= 0 && i < optionCount))]
    .sort((a, b) => a - b);
}

/**
 * What one answer to a scored question is worth.
 *
 * A right answer is a hundred, and on a question with a countdown it is worth
 * up to fifty more, in proportion to the time still on the clock when the vote
 * reached the object. The Worker measures that arrival itself and never reads
 * a time a phone reports, because a phone can say whatever it likes about when
 * it answered.
 *
 * A question with no countdown pays no bonus at all, and that is not an
 * oversight: with no clock there is nothing to be fast against, and rewarding
 * whoever happened to answer before the presenter moved on would be scoring
 * the room's attention span rather than its answers.
 */
export const RIGHT_POINTS = 100;
export const SPEED_POINTS = 50;

export function answerPoints(right, msLeft, msLimit) {
  if (!right) return 0;
  if (!(msLimit > 0)) return RIGHT_POINTS;
  const left = Math.min(Math.max(msLeft, 0), msLimit);
  return RIGHT_POINTS + Math.round(SPEED_POINTS * (left / msLimit));
}

/**
 * Font weight for a cloud entry, as a 0..1 position between the rarest and the
 * commonest word. Square root, not linear: one word said twenty times in a
 * room of twenty otherwise renders every other word as unreadable dust.
 */
export function cloudWeight(count, maxCount) {
  if (maxCount <= 1) return 1;
  return Math.sqrt(count / maxCount);
}

/**
 * Whether the projected screen should list a question's options before
 * anybody has answered. True for a choice question with no responses: the
 * presenter otherwise sees only the prompt and cannot tell that the question
 * carries its options.
 */
export function listsOptionsWhenEmpty(data) {
  return Boolean(data) && data.type === 'choice' && data.responses === 0
    && Array.isArray(data.options) && data.options.length > 0
    && Array.isArray(data.counts) && Array.isArray(data.percentages);
}

/**
 * The start a vote is timed against, for the speed bonus. A question can be
 * started more than once (the presenter goes back to it, or restarts its
 * timer), and each vote belongs to the last start at or before its arrival.
 * A vote older than every start is measured against the first one. Null when
 * no start was recorded.
 */
export function startFor(starts, at) {
  const list = (Array.isArray(starts) ? starts : [starts]).filter((s) => typeof s === 'number');
  if (list.length === 0) return null;
  let found = list[0];
  for (const s of list) if (s <= at && s >= found) found = s;
  return found;
}
