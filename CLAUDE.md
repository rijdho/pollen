# Pollen: conventions

Live audience questions on one Cloudflare Worker. Read the root
`Desarrollos/github/CLAUDE.md` first; this file only records what is specific here.

## The one design decision everything else follows from

Every WebSocket message is a billed request. So:

- **The presenter's socket carries the tally**, pushed on every vote. There is one of it.
- **Phones carry the current question only**, pushed when the presenter moves.

That split is also why a question's picture is stored and delivered the way it is, and the
asymmetry is deliberate rather than an oversight:

- **Phones get the picture inline**, riding along with the question push, which happens
  about ten times a session. Zero extra requests.
- **The projected screen fetches it** from `/api/rooms/:code/image?idx=N` and caches it.
  Its socket is the one pushed on every vote, so a hundred kilobytes there would be a
  hundred kilobytes per vote. Ten requests on one device instead.
- **Pictures live in their own SQLite table, not in the question's spec.** `questions()`
  reads every spec and runs on every vote (`scored()`, `vote()`, both views); pictures kept
  in the spec would mean re-reading two megabytes of them each time somebody taps an
  option, on a backend billed by rows and bytes read. This one is easy to undo by accident:
  putting the bytes back into `prepareQuestion`'s spec would work perfectly in a two-person
  test and cost a fortune in a lecture hall.

Pushing results to the room, or letting phones poll, blows the free daily allowance with
a single workshop (the README has the arithmetic). If a change makes the room receive
anything per-vote, it has changed the cost model, not just the feature.

### The open option is bounded on purpose

A multiple choice can leave its last option open, and what the room writes then becomes a
bar. That puts room-typed text into the one payload that is pushed on every single vote,
which is exactly the thing the whole design exists to keep small, so two bounds hold it:

- **Written answers fold before they are counted**, on the word cloud's key, so a hundred
  people typing one answer three ways are one bar and not three.
- **Only the ten commonest are sent**, `LIMITS.choice.maxWritten`, with the tail counted as
  a number. The export takes a different path (`results(q, true)`) and is not capped at
  all, because a download is pushed to nobody. Raising the cap is a cost decision, not a
  layout one; raising it to Infinity for the live tally would hand the room a way to grow
  the presenter's every message.

Two smaller decisions worth not re-deriving. The text is a **second row** for the same
voter (`seq 1`) rather than a field inside the pick row, so every reader of that table
that predates it keeps working, and it is deleted before it is rewritten so that changing
your mind can take the text back. And **an open option and a right answer are refused
together** at creation: a written answer cannot be right or wrong unless somebody judges
it, and the scoreboard counts itself.

## Three departures from the family, all deliberate

- **The corner radius is 8px / 4px, not the family's 14px / 9px**, and the bars follow it
  rather than being pills. Every other token is identical to the other five tools; this is
  the only value that differs, it was asked for, and it is recorded here so it does not
  read as drift. A full austere variant was built as a prototype behind `?skin=austere` on
  2026-09-10, looked at, judged too far, and deleted whole. Lowering the radius is what
  survived of it. If the family ever moves, move this with it.


- **The app is served by the Worker, not by GitHub Pages.** Static asset requests are free
  and unlimited, a navigation request does not invoke the script at all, and one origin
  means no CORS and a join URL short enough to read off a wall. The GitHub `homepage`
  points at `pollen.rijdho.org`, not at a Pages site.
- **The Content-Security-Policy is a real header** in `public/_headers`, not a `<meta>`,
  which is the only way to get `frame-ancestors`. Verify it by breaching it in a browser,
  not by reading it.

`style-src` has no `'unsafe-inline'` and must not gain one. Bar widths and word sizes go
through `element.style`, which CSP does not govern; a `style=""` attribute anywhere would
force the policy open and re-admit every injected style attribute with it. A test asserts
the policy has no `unsafe-*`.

## Shared code has one home

`public/js/shared/` is imported by the Worker, by the browser and by the tests. The Worker
bundles it, so the numbers on the projector are the numbers under test. Do not copy a
function into `worker/src/`.

**Every relative import carries `?v=N`, and every N is the same**, Worker included. The
bundler resolves the query fine (checked). A test pins it.

## Where the character folding lives, and why

`shared/sanitize.js` is the boundary between what a participant types and what a room
reads on a wall. Its character classes are built from code points rather than written as
literals, because everything it removes is invisible and a literal would be unreviewable.
Bidirectional overrides are the ones that matter most: they change what is displayed
without changing the string, so a moderator can approve one thing and the room can read
another.

Accents are not folded. `año` and `ano` are different words, and that particular merge is
a joke at the room's expense in letters a foot high.

## What may reach a phone

`publicQuestion()` in `room.js` is the gate. Which options are right is stripped from every
participant and follower payload until the presenter reveals them; the presenter's own view
rebuilds the full spec. Sending it and not drawing it is not privacy, it is a network panel
away.

The same rule shapes audience questions. Their public id is a plain position within the
question, never anything derived from the asker, because the list is read by the whole
room. `own` is computed per request, so each viewer learns only about their own items.

## Traps already paid for

- **Do not create the SQLite schema in a Durable Object constructor.** A closed room calls
  `deleteAll()` while the instance stays in memory, so a constructor that recreated the
  tables answered 500 instead of 404, and would resurrect a deleted room as an empty shell
  that is billed for its own emptiness. Both objects create their schema lazily.
- **A taken code and unusable questions are different failures.** They shared a 409 once,
  so the router retried five times and answered 503 naming neither. Taken is 409 and worth
  retrying; unusable is 422 and never is.
- **`_headers` rules add rather than replace.** A `Cache-Control` on `/*` and another on
  `/fonts/*` both land on a font and the browser takes the first, so the fonts revalidated
  on every load while the header claimed `immutable`. Only `/fonts/*` sets it.
- **DOM `append()` stringifies its arguments.** A conditional child written as `x && node`
  puts a literal `false` on the page. `el()` filters falsy children and `appendAll()` does
  the same for lists built outside it; never call `node.append(...)` with a maybe-null.
  This reached a screen **three times**. The check added after the second one missed the
  third because it was written for the two pages that happened to be open, which is the
  same mistake as writing a rule for the instance instead of the class. `tests/ui.mjs` now
  fails on any of `null`, `undefined`, `false`, `NaN` or `[object Object]` appearing as a
  word on **every** view, including the home page in both its states: a device with nothing
  saved and one that has opened a room are different branches of the same conditional, and
  only the first was broken.
- **Do not run one `python3 -c` replace across two functions that share a line.** The qa
  and cloud writers had identical `INSERT` statements; an unbounded `.replace` patched both
  and left the cloud path referring to a variable that only exists in the other. It failed
  as a 500 on the next vote, not at parse time.
- **A browser page that holds a WebSocket never reaches `networkidle0`.** Puppeteer waits
  for it forever and the run hangs with no output, because the results were only printed at
  the end. Wait for a selector and print as you go.
- **Never drive a control that opens `confirm()`.** A modal dialog blocks the whole
  automation session. `tests/ui.mjs` ends the room over the API instead.
- **A second tab shares local storage.** The check that a stranger cannot open the presenter
  view passed while proving nothing until it used an isolated browser context.
- **The voter token must be 8 to 64 characters** of `[A-Za-z0-9_-]`. Shorter is refused
  with `no_voter`, which is a 400 and no broadcast, so a socket read after it hangs.

## A clone cannot end up using this deployment

Three independent things stop it, and none relies on the other two:

1. **Every URL in the browser is relative.** `fetch(path)`, `new URL(path, location.href)`
   and `location.origin` for the join and recovery links. Nothing names a host.
2. **`connect-src 'self'`** in `public/_headers`. A hardcoded absolute URL added by mistake
   is refused by the browser before the code gets a say. `tests/assets.test.mjs` pins the
   directive to exactly `'self'`.
3. **The API sends no CORS headers.** Even with the policy loosened, another origin's page
   gets no usable reply.

Verified on 2026-09-10 by trying to break it: loosening the policy AND hardcoding the
production host still produced only "no connection". `tests/ui.mjs` also records every
request and every WebSocket of a full session and asserts none left the origin, which is
confirmatory rather than primary, and its comment says so.

## It runs in two places, and `server/` is not a second implementation

`npm run serve` runs the whole tool on Node. `server/durable.mjs` provides the Durable
Object interface (`sql.exec`, `setAlarm`, `deleteAll`, `acceptWebSocket`, `getWebSockets`,
`idFromName`, `blockConcurrencyWhile`, `serializeAttachment`, `WebSocketPair`) on top of
`node:sqlite` and `ws`, and `server/index.mjs` imports `worker/src/` **unchanged**.

That is the whole design constraint: one implementation of the room, two platforms. A copy
of the logic in `server/` would drift, and the copy nobody runs before a workshop is the one
that breaks. `tests/portable.test.mjs` fails if `server/` names an application table,
mentions any of the tallying or input functions, or contains a second copy of the security
policy, which it parses from `public/_headers` instead.

Proved rather than claimed: `POLLEN_BASE=http://127.0.0.1:8789 npm run live` and the same
for `npm run ui` pass all 199 and all 94 checks against the Node server, which are the
suites that pass against the Worker. Re-proved on 2026-12-03.

**The variable is `POLLEN_BASE`.** Every harness reads that name and nothing else, so a run
started with a different one (`POLLEN_ORIGIN`, say) silently falls back to the default
`http://127.0.0.1:8788` and tests the Worker twice while appearing to test both. That
happened on 2026-09-10 and the mistake reached a release note before it was caught. The
cheap check is to look at which process holds each port, rather than trusting the command
line: `lsof -ti :8789 -sTCP:LISTEN | xargs ps -o command=`. `server/index.mjs` takes its
port from `PORT`, not from an argument, so `node server/index.mjs --port 8789` binds 8788
and collides with wrangler.

**`npm run dev` names its port.** It was a bare `wrangler dev` until 2026-09-21, and
wrangler's own default had moved to 8787 in the meantime, so the documented `npm run live`
and `npm run ui` went to 8788, found nothing, and failed as a server that was never
started. The script passes `--port 8788` now. A default that lives in somebody else's tool
is not a default this repository has.

## Room-typed text and the width of a screen

Every cap in `LIMITS` is a promise about the longest thing somebody can send, and none of
them promises a space. A 250-character prompt, a 100-character option or a 240-character
audience question can be one unbroken word: German compounds are the honest case, a hashtag
or a URL the common one.

A grid or flex item will not shrink below its content unless told to, so an unbreakable word
pushes its container wider, and the page with it. On 2026-09-10 that was true in nine
places at once and had been since each was written. The two halves of the fix always go
together: `minmax(0, 1fr)` (or `min-width: 0`) lets the column shrink, and
`overflow-wrap: anywhere` lets the word break once it has to. Breaking beats clipping, since
a label cut mid-word is unreadable at fifteen metres while a wrapped one is merely taller.

`tests/ui.mjs` pins it, and two things about how it measures are worth keeping:

- **Compare `scrollWidth` with `clientWidth`, never the bounding rectangle.** The first
  version compared rectangles and reported the page clean while the question's own text
  overflowed its box by 2,400 pixels: the box was the right width and only its contents
  were not.
- **Load the page at each width; do not resize into it.** The bars and the cloud size
  themselves in pixels through `element.style` at render time, so resizing without a redraw
  measures a layout computed for the old width. A projector arrives at its size.
- Skip anything inside an `<svg>` and anything with a `clientWidth` of zero. Both report a
  `scrollWidth` that means something else: SVG sizes itself, and the histogram's mean marker
  is a deliberate 0px rule whose label hangs off it.

Three things that cost time when this was built, all in the seam rather than the logic:

- **`stub.fetch()` takes a URL string on Cloudflare**, and the router uses that form for the
  throttle object. The adapter has to wrap it into a `Request` or the first room creation
  dies with "Invalid URL".
- **The upgrade response must expose the socket as `webSocket`**, because that is the
  property the router tests to tell a connection from a payload. Under any other name the
  router wraps the response afresh and the socket is dropped.
- **Node's `Response` refuses status 101**, so the adapter replaces the global with a
  subclass that recognises the upgrade. It is the only global it touches.

## Room lookups are not rate limited, on purpose

Measured against production on 2026-09-10: 25 consecutive lookups of non-existent codes all
answered 404 with nothing throttling them.

Guessing a room is infeasible. 28^6 is 481,890,304, so with five rooms live it takes about
96 million lookups to hit one. What is real is the quota: a scanner at a couple of requests
a second exhausts the free plan's 100,000 a day in about fourteen hours, and the site is
down until it resets.

**Do not answer this with an IP rate limit.** Cloudflare's free plan gives one rule counting
by IP over ten seconds, and the use case here is two hundred people behind one campus NAT
joining within the same ten seconds. A threshold low enough to stop a scanner refuses a
lecture hall, which is the failure that actually matters. An in-Worker limit is worse still:
the request has already been billed by the time the Worker can refuse it.

Rooms are ephemeral, so the damage is a day of unavailability rather than a loss. It is in
the README's caveats. A deployment that needs the guarantee runs on a paid plan or behind
its own edge rules.

## Why there is no database, and what to say when asked

The Durable Object is the storage AND the single point every vote passes through, which is
what makes counting correct without locks and gives the room's WebSockets a home.
Cloudflare's framing: Durable Objects coordinate between clients and give strongly
consistent storage attached to the same object. A database gives the second half only.

The README carries the long answer under "If you want it to store things somewhere else".
The short one, so it is not re-derived:

- **D1 instead of the object** replaces storage and leaves coordination and the sockets
  homeless, so you need a Durable Object anyway and end up with two stores that must agree.
  Do not.
- **Keeping results past the room** is what the question usually means, and it needs a
  webhook, not a database: post the export to a URL the presenter owns, from `Room.alarm()`
  and from the close action. Roughly thirty lines, one new binding, nothing else changes.
  It is the one storage variant worth building and it is not built.
- **Off Cloudflare** is a port, not a setting: `shared/`, `public/` and the tests carry
  over, `worker/src/` is rewritten.

## Two Wrangler configs, and why

`wrangler.toml` is this deployment: it carries the custom domain route and `workers_dev =
false`. `wrangler.self-host.toml` is the same file without those two things, so a clone
deploys to the cloner's own `workers.dev` with no editing.

Two homes for one thing is exactly what the root conventions warn drifts, so
`tests/selfhost.test.mjs` pins them: every line of the real config except the two personal
ones must appear in the self-host one, neither may gain a line the other lacks, and the
Worker must still ask for no binding beyond the two Durable Objects. **A new binding is a
new setup step for everyone self-hosting**, and that test is where it shows up.

The reason "connect it to your own database" has no steps is that there is no database: the
rooms are Durable Objects, created inside whoever's account deploys it. Keep it that way.

## Tests

Three suites, and they cover different things. `npm test` is unit only and needs no
server. `npm run live` needs `npm run dev` in another terminal and drives the real
runtime: storage, the key gate, both socket kinds, the server clock, the rate limits and
the creation throttle.

Each live run uses its own `cf-connecting-ip` from the documentation range, because the
creation throttle is real storage with a one-hour window and a fixed address would make
the second run of the day fail on its first room.

The QR fixture in `tests/fixtures/` was verified once by decoding it with an independent
implementation (`zxing-cpp`), which read back the exact URL. **Regenerating it without
decoding the new matrix would make that test vacuous.**

## Where this is, 2026-12-03

Public, released, deployed and citable. v1.10.1 is the last tag and what runs at
`pollen.rijdho.org`, with the deployed files compared to the tree by hash rather than by
trusting a deploy log, and the word cloud of the README drawn on the live deployment in a
room opened and closed for the purpose. Its version DOI is recorded in the commit after the tag, because
Zenodo does not mint one until it has processed the GitHub release. `main` therefore runs
ahead of the tag by that record and by whatever notes were written afterwards, which is
the normal state here and not work waiting to be released.

    npm test        121 unit tests, no server needed
    npm run dev     wrangler on http://127.0.0.1:8788
    npm run serve   the same tool on Node, no Cloudflare
    npm run live    199 checks against a running server    (needs dev or serve)
    npm run ui      94 checks driving the pages in a browser (needs a server + Chrome)

`npm run ui` and `npm run screenshots` need a Chrome that is not a dependency of this repo:
`npm i puppeteer --no-save`, or point `CHROME_PATH` at one. Deploying runs `npm test` first
but not the other two; run all three, against both platforms, before a release.

**`npm run ui` opens five rooms, and the creation limit is thirty an hour per address.**
Six runs in an hour exhausts it and the suite stops with a message saying so. Local
Durable Object state lives in `.wrangler/state` and is disposable: deleting it and
restarting `npm run dev` clears the throttle along with every local room.

What exists: five question types (multiple choice, rating scale, ranking, word cloud,
audience questions with support votes), a multiple choice whose last option can be left
open for the room to write, right answers and a scoreboard with a speed bonus, server-timed
countdowns, questions added to a live room, saved question sets exportable as a file,
recovery links, a right answer correctable on a room already running, the question showing
editable (whole before its first answer, its text after), results as JSON or CSV,
a word cloud downloadable as a picture, an optional
per-question tally on phones which those who answered read again once the question ends,
a timer that can be restarted, a CSV guarded against formulas, English, German and Spanish
(1.10.0 and 1.10.1 were in English only), light and dark. It runs on Cloudflare and on Node from the
same code.

Live at `https://pollen.rijdho.org`. Concept DOI `10.5281/zenodo.22685893`, which is the
one to cite and the one on the badge and in the page footer; version DOIs go in the
CHANGELOG under their own release heading.

### Pick up here

1. **A results webhook**, with everything it has to handle written down under "Worth
   building next" below. It is the answer to "can I connect it to my own database". Asked
   about and deferred on 2026-09-21, for a reason worth keeping: a Worker that POSTs to a
   URL anyone can type is an outbound request to wherever a stranger says, so the design
   has to answer that before it answers anything about convenience.
2. **The open option cannot be moderated.** What the room writes on a multiple choice goes
   straight to the screen, folded but unapproved, which is what was asked for. A room that
   needs a queue has the word cloud's switch as the model, and it would be the same shape.

3. **A question's start is a list** in the meta `startedAt:${idx}`, cut to the last ten, and
   `startFor()` in `shared/aggregate.js` picks the one a vote is timed against. A change that
   writes one number there again brings back the bonus that grew on a restart;
   `tests/live.mjs` fails on it.

Decided and closed, so they are not debt:

- **Audience questions keep their approval queue** (2026-09-21). A cloud entry is one to
  three words and a question is a whole sentence, which is the asymmetry, and it is
  deliberate.
- **The room cannot attach pictures, only the presenter can** (2026-09-10). An anonymous
  photograph three metres wide has no moderation story and no accountable author, because
  audience items carry a position rather than a device token on purpose.
- **A live question is edited whole only while it has no answer** (2026-12-03, asked for by
  Ricardo; it replaces the rule of 2026-09-22 below). The `edit` action changes text, options
  and settings while `votes` holds no row for the question, and only the text afterwards. The
  type and the picture stay, and the action does not write `idx`. `tests/live.mjs` pins the
  whole edit, the refusal after an answer, the type and the picture.
- **The answer key of a live question is editable at any time** (2026-09-22). Asked for as
  "editing questions" and narrowed on purpose. A vote is a set of option indices and the key
  is read beside it, so correcting a key recounts the board and touches nothing else;
  renaming an option would leave every vote pointing at a position that now reads
  differently, and removing one would drop its votes silently, because `tallyChoice` counts
  only indices that still exist and `tallyScale` only values still in range. Neither throws.
  A quiet undercount on a projector is indistinguishable from a result, which is why the
  refusal is the feature. Deleting or reordering questions is a separate problem again:
  `idx` is the key in `votes.q`, `images.idx` and the meta `startedAt:${idx}`, which is why
  `add` only ever appends.
- **A picture is capped at 100 KB and 1280 pixels** (`LIMITS.image`), reached by
  re-encoding in the browser rather than by refusing the file. The floor is quality 0.5 in
  `imagefile.js`; below that text stops being readable, so an image that will not fit is
  refused with a named cause instead.

**No work is unreleased.** v1.10.1 is the last tag and what runs at `pollen.rijdho.org`;
what sits on `main` ahead of it is the version DOI record. When the next one
is worth a DOI: the concept DOI never changes, and the version DOI replaces its
predecessor in `CITATION.cff` rather than accumulating beside it, because superseded
version DOIs live in the CHANGELOG under their own release heading.

**Three files carry the version, not two.** `package.json` sat at `0.1.0` through the
first seven releases, which is what an unpublished private package tends to do, and was
set to the real number on 2026-09-21. Nothing reads it: not the Worker, not a test, not
the deploy, which is exactly why it drifts unnoticed. Bump it with the CHANGELOG heading
and `CITATION.cff`, in the same commit.

Done and not worth redoing: the leak sweep over the working tree and the full object
history, whose only hits in the entire history are the AGPL's own wording about passwords,
a README sentence saying the room code is not a secret, and a `.gitignore` line; the GitHub
About block; screenshots against the deployed URL; the browser verification of the policy,
done by breaching it; and the entry in `rijdho.github.io/data/cv.json` under `experiments`,
added on 2026-09-10 with the concept DOI.

## The Spanish and German are written, not translated

**History (2026-12-03):** 1.10.0 and 1.10.1 were in English only, under the family rule of
English-only pages. Ricardo asked for the German and the Spanish back the same day, so
Pollen is an exception to that rule by his word. 1.11.0 has the two catalogues and the tests
described here again, with the texts written since (the edit panel, the restart button, two
errors) written in both. The switch in the header is drawn only when `LOCALES` has two entries or more.

Every tool in this family writes both without addressing the reader: infinitives,
impersonal `se`, passives, noun phrases. `orcid-finder` says "Encuentra las cuentas ORCID
que declaran una institución" and "Anstellungsdatensätze werden gelesen"; `coara` has a
test named "translated planText stays free of second-person address".

This catalogue was originally produced by translating the English sentence by sentence,
which gave sixteen Spanish strings in the usted imperative, twenty-nine German ones with
Sie, Ihr or Bitte, and calques like "vea llegar las respuestas" and "el borde de la red".
Rewritten on 2026-09-10, and `tests/i18n.test.mjs` fails if either form comes back. The
English does address the reader, on purpose, because it is the original and not a
translation of anyone's grammar; a third test records that so the first two do not look
like a double standard.

**Those two rules were themselves written for the instance, and were rewritten on
2026-09-21.** Each was a list of the forms already found: eleven capitalised Spanish verbs,
and three cases of the German polite possessive. Five strings sat in the catalogue passing
them, including `home.resume`, which was "Ihren Raum wieder öffnen" in German and "su sala"
in Spanish; the widened rule then found two more. The shape is what is worth keeping:

- **The pronouns and clitics are a class** and are matched as one, in any case.
- **The Spanish imperative cannot be**, because it is spelled exactly like a third-person
  subjunctive: "tantas como haga falta" and "Haga clic" are the same form. That half stays
  a list, is matched only capitalised, which is where an imperative to a reader lands in a
  catalogue of labels, and says so in the test. Matching it in any case put two innocent
  strings in the dock, and a guard that cries wolf gets switched off.
- **Where "su" or "le" really is a third person**, the string is named in `ES_THIRD_PERSON`
  with who it refers to, and a test fails if one stops matching, so an exemption cannot
  outlive the string it was written for. That is the same device as the `ASSEMBLED` prefix
  pinning a few tests above.
- **A test plants the six forms that walked through the old rule** and asserts each is now
  refused, plus six the family does write and asserts each still passes. A rule that cannot
  fail on the strings that caused it to be rewritten is a memory, not a rule.

### One thing that is not this repo's to fix

`life.rijdho.io` has no DNS record, and neither does `rijdho.io`. Every sibling tool links
to `https://rijdho.github.io`, which is what this one now does too. If the personal site is
meant to move, that is a separate job: point the domain, then migrate the footer link in all
six repos at once rather than in this one alone.

## The cloud layout

`shared/cloudlayout.js` places words on an Archimedean spiral and refuses to overlap. Two
properties are load-bearing and both are pinned by tests:

- **Deterministic.** The projected screen redraws on every vote. A layout with any
  randomness in it reshuffles the whole cloud each time, which is unreadable however good
  each frame looks. Positions come from a hash of the word, never from `Math.random`.
- **Never overlapping.** Two words on top of each other are not a flourish, they are a word
  nobody can read. A word that will not fit is reported in `dropped` and the screen says how
  many, rather than being silently lost. What is kept apart is the box of each word, and since
  1.10.1 `measureWord` in `views/present.js` makes that box the ink of the word (the ascent
  and descent the canvas reports, at weight 800, the heaviest a word is drawn at) and returns
  `rise`, the part above the baseline; `baselineShift()` puts the baseline there on the
  screen and in the picture. Until 1.10.0 a box was 0.78 of the font size and did not reach
  the tail of a g, p or y, which touched the word underneath ("Trust" on the p of
  "Transparency" in the README image of that version). `tests/ui.mjs` measures the ink of
  every drawn word and fails when two touch; only a browser can see it.

Measurement is injected, so the module has no DOM and the tests use a predictable ruler
instead of depending on how one font happens to render.
