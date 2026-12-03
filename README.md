# Pollen

[![DOI](https://zenodo.org/badge/DOI/10.5281/zenodo.22685893.svg)](https://doi.org/10.5281/zenodo.22685893)

**Ask a room a question and watch the answers arrive, without anyone signing in to
anything.**

Multiple choice, rating scales and word clouds for a talk or a class. The room joins by
typing a six-character code or pointing a phone at a QR code, answers on the phone, and
the results build up on the projected screen. There is no account, no cookie, no
analytics and no request to any third party. The room deletes itself when the session is
over.

For anyone who runs workshops, lectures or seminars and wants the live-poll part without
handing an audience to a commercial platform.

🔗 **Live:** https://pollen.rijdho.org

Available in **English, German and Spanish** (auto-detected, switchable), with a light
and a dark theme. Versions 1.10.0 and 1.10.1 were in English only.

![The projected screen during a multiple-choice question whose last option was left open.
The join address and the room code fill the left of the header, a QR code sits beside it,
and the counter reads 15 answering. Below, the question "Which of these worries you most?"
with three lettered bars: A Cost at 27% with 4 answers, B Time at 20% with 3, and C "Nobody
reads it" at 33% with 5, the leader picked out in violet. Under them, two answers the room
wrote for itself, in italics and without letters: "Reviewer time" at 13% with 2 and "Losing
the data" at 7% with 1.](docs/presenter-choice.png)

## What it does

Five kinds of question, added when the room is created or at any point while it is
running:

- **Multiple choice.** Up to eight options, single or multiple selection. Bars with whole
  percentages that add up to exactly 100. The last option can be left open, and then the
  room writes an answer nobody listed: up to 100 characters, merged by spelling the way
  a word cloud merges, drawn as bars beside the options and carrying no letter, because a
  letter is there so somebody can call out "B" and nothing can be called out that was not
  on the screen when the room answered. The ten commonest written answers are projected
  and the rest are counted in a line under them; the download carries every one. It cannot
  be combined with a right answer: a written answer cannot be scored unless somebody
  judges it, and the scoreboard counts itself.
- **Rating scale.** Two to ten steps with labels at each end. Histogram with the mean
  drawn where it actually falls, plus the median and the number of answers.
- **Word cloud.** One to three short entries per person, merged by spelling, then packed on
  a spiral so it reads as a cloud rather than a list. Two words never overlap: the box
  kept clear around a word is its ink as the browser measures it, the tail of a g, p or y
  included. A word that
  cannot be fitted is reported rather than dropped in silence, and the presenter can read
  which ones those were, in a list that sits with the tools and disappears when the screen
  goes full screen, because that list is for the person next to the screen and not for the
  room. The layout is deterministic,
  which matters more than it sounds: the screen redraws on every vote, and a cloud that
  reshuffles each time is unreadable.
- **Ranking.** Two to eight things put in order, reordered on the phone with buttons rather
  than by dragging, which competes with the page's own scrolling and loses. The projector
  shows the average position each one was put in.
- **Audience questions.** The room writes the questions and supports each other's; the
  presenter sees them ordered by support and answers the ones that rise.

Every question's type is a control rather than a label, so the first one is not stuck as
whatever the editor opened with, and a question written as the wrong type can be switched
without losing what is already typed. The arrows beside it reorder the set, and they are
disabled at the ends rather than doing nothing.

![The question editor. The first question is numbered 1 and carries a dropdown reading
"Multiple choice", with an up arrow greyed out, a down arrow and a Remove button on the
right. Below it the question "Which of these worries you most?", a "Choose a picture" button
with the note that a picture is scaled to stay under 100 KB, two options, and the settings
for right answers, multiple answers, how the screen draws it, a countdown and showing the
tally on phones.](docs/editor.png)

Any multiple-choice question can be given a right answer, which turns it into a quiz: the
presenter reveals the answer when they choose, and a scoreboard appears for whoever
entered a name. Any question can be given a countdown, timed by the server so it cannot be
extended from a phone.

A right answer scores a hundred, and on a question that has a countdown it is worth up to
fifty more for arriving early. The clock is read where the vote is stored, inside the
object, and never from anything a phone says about its own: a device that lies about when
it answered is describing a room it is not in. A question can be started again, by going
back to it or with "Restart the timer", and an answer given before that keeps the bonus of
the start it was given under. A question with no countdown pays no bonus
at all, because with no clock there is nothing to be fast against, and the board still
shows how many answers were actually right underneath the points, which is what the room
came to find out.

![The projected screen during audience questions. Four questions from the room, ordered by
support: "How do you fund the repository after the grant ends?" with 3, "What happens to
the data if the platform shuts down?" with 2, "Does this work for a department with no
metadata staff?" with 1, and "Can we reuse your rubric for our own audit?" with none. The
most supported one is picked out in violet.](docs/presenter-qa.png)

![The projected screen during a rating scale. A large violet 3.9 labelled MEAN sits to the
left, with "Median 4 · 12 answers" under it. To the right, five columns headed 0, 1, 2, 6
and 3 answers, the tallest picked out in solid violet, and a black dashed line crossing it
at 3.9.](docs/presenter-scale.png)

The presenter moves the room from one question to the next, can stop and reopen answers,
restart the countdown of a timed question without deleting its answers, clear a question,
download the results as JSON or CSV, or end the session and delete everything. A multiple
choice shows its options on the projected screen, as bars at zero, before the first answer.

A room takes up to 25 questions, a question up to 250 characters and an option up to 100.

The question on the screen can be edited from the presenter page. While nobody has answered
it, its text, its options and its settings can change. Once it has an answer, only its text
can, because the answers already in point at the options as they are. Its type, its picture
and its place in the order stay as they are.

**On the projected screen**, the join block collapses to a single line once the room has
joined, which gives back the quarter of the height the code and the QR were holding, and a
full-screen mode drops this page's own header, footer and tools as well as the browser's,
fading the controls out until the mouse moves. A multiple choice can be drawn as bars, as a
donut or as one dot per answer; bars stay the default and the setting says why, because
comparing a length is easier than comparing an angle from the back of a room.

Results stay on the projector by default. A question can be set to show them on the phones
as well, and then each person sees them on their own device twice: once when they answer,
and again when the question is closed or its clock runs out. The second moment is the one
worth reading, because it is when the numbers stop moving, and it is exactly where the panel
used to vanish and leave a line saying the answers were closed. It costs at most two extra
requests per person per question, which is linear and affordable where a live feed to every
phone would not be; that arithmetic lives here rather than in the setting, which says what
happens in the room instead of what it costs to run.

Results download as JSON or as CSV. In the CSV, text that starts with `=`, `+`, `-` or `@`
gets an apostrophe in front, so that a spreadsheet does not read an answer typed by the room
as a formula. A word cloud also downloads as a picture, which is the
thing a room actually remembers: the same layout that was on the wall, at twice the size so
it survives a slide, in whichever theme the session ran in, and carrying the line about the
words that did not fit if there were any. It is the one export that is about the drawing
rather than the numbers, so the button is on the cloud and nowhere else.

![The projected screen during a word cloud. Access, Reuse and Transparency are the
largest, packed together with smaller words around and between them, several set
vertically.](docs/presenter-cloud.png)

### Keeping your work without an account

The two things an account normally buys are a place to keep your questions and a way back
into your own session. Both are here without one.

A **question set** is saved on your device and can be exported as a JSON file, which is
yours: carry it to another machine, keep it as a backup, or hand it to a colleague. Opening
a room from a set takes one click, and the set is never sent anywhere until you do.

A **recovery link** reopens a running room on another device. The key travels in the URL
fragment, which browsers never send to a server, so it stays out of request lines, out of
edge logs and out of referrers; the page claims it, writes it to that device and strips it
from the address bar. Anyone holding that link controls the room, and the button that
copies it says so.

### A picture on a question

Any question can carry one, whichever of the five types it is: a figure to choose between,
a photograph to rate, a diagram to name in three words. The presenter attaches it; the room
does not. That is a deliberate limit rather than a missing feature, and the reasoning is in
the caveats.

The file is not checked and refused, it is **rescaled and re-encoded in the presenter's own
browser** until it is under 100 KB. A four-megabyte photograph off a phone is a normal thing
to attach, and answering it with "too large, resize it yourself" would hand the work back to
the person the tool exists to help. It is scaled to at most 1280 pixels on its longest side
and then re-encoded at falling quality until it fits, preferring WebP. Only an image that no
quality setting will squeeze under the cap is refused, and the refusal says which case it is:
that is a slide full of small text, where going lower would give back something illegible.

Only JPEG, PNG and WebP are carried, and only as bytes. An SVG is refused because it is a
document rather than a picture, and an address on somebody else's server is refused because
every phone in the room would then fetch it, which is the one promise the front page makes.

A description can be written alongside it, read out by a screen reader and shown if the
picture does not load. It travels into the results download; the picture itself does not.

![The projected screen during a multiple-choice question that carries a picture. Question 5
of 5 reads "Which of these two readings fits the data?" above a false-colour plot with a
bright round feature left of centre. Below it, option A, "The one on the left", stands at 67%
on 6 answers and option B at 33% on 3.](docs/presenter-image.png)

### What the room types

Whatever a room types goes on a wall in front of everyone, so the two free-text types treat
that differently.

**Word cloud entries go straight to the screen.** They are one to three words, already
folded as below, and holding each one for approval turned every cloud into a queue the
presenter had to work through while the room waited. Approval is still there per question,
off unless asked for, for a room you do not know.

**Audience questions wait for approval by default.** They are whole sentences, long enough
to say something you would not want on a wall, and the presenter is going to read them out
anyway.

Entries are folded before a moderator ever sees them: bidirectional override characters
are stripped, because they reorder what is *displayed* without changing the string, so a
moderator could approve one thing and the room could read another. Zero-width characters
go too, since they let one word masquerade as two. Stacked combining marks are capped so
an entry cannot spill out of its row.

## How it works

One Cloudflare Worker serves the whole thing, and each room is one
[Durable Object](https://developers.cloudflare.com/durable-objects/) holding a small
SQLite database with the questions, the votes and nothing else. When the room's alarm
fires, twelve hours after it opened, the object deletes itself.

```mermaid
graph LR
  accTitle: How a room works
  accDescr: Phones send votes over HTTP to a Worker, which forwards them to one Durable Object per room. The object pushes the running tally to the presenter's screen over a WebSocket, and pushes only the current question to the phones.

  phone[Phones] -->|POST a vote| worker[Worker]
  worker --> room[(Durable Object<br/>one per room)]
  room -->|tally, on every vote| screen[Projected screen]
  room -.->|current question only,<br/>when the presenter moves| phone
  room -->|alarm after 12 hours| gone[deleteAll]
```

The split in that diagram is the whole design. Every WebSocket message is a billed
request, so what is broadcast to the whole room has to be rare:

- the **presenter's** socket gets the full tally on every single vote, and there is one
  of it;
- the **phones** get the current question and nothing else, pushed only when the
  presenter actually moves, which is perhaps ten times in a session.

Phones never receive the running results. That is a deliberate limitation and the reason
this fits in a free plan at all. Audience questions are the one list a phone does see, and
it is **fetched when asked for rather than streamed**, for exactly the same reason: a room
supporting each other's questions changes the list every second or two, and pushing that to
everyone would multiply it by the size of the room.

Which options are right never reaches a phone until the presenter reveals them. Sending
them and simply not drawing them would put the answer one network panel away from anyone in
the room, which on a quiz is the whole game.

### What it costs to run

A workshop of 200 people answering 10 questions, counted against Cloudflare's free daily
allowance of 100,000 requests:

| Approach | Requests for that session | Share of a day |
|---|---:|---:|
| This design | about 6,200 | 6% |
| Phones poll every 3 seconds | about 240,000 | 240% |
| Tally pushed to every phone on every vote | about 400,000 | 400% |

Serving the page itself costs nothing: static asset requests are free and unlimited, and
a navigation request does not invoke the Worker at all, so someone typing the join
address is not a billed request. Durable Objects hibernate between votes, so a room that
sits open through a two-hour session is not billed for the waiting.

**A picture on a question does not change that table.** It is authored once by the
presenter, not once per person, so it does not scale with the size of the room. Phones
receive it inline with the question they are pushed when the presenter moves, at no request
of their own. The projected screen fetches it over HTTP instead, once per question and then
from its own cache: that screen holds the socket carrying the tally on every single vote, so
nothing large may ride on it. Ten questions with pictures cost ten extra requests on one
device.

The same reasoning shapes the storage. Pictures live in a table of their own rather than
inside the question, because the row holding a question is read on every vote; twenty-five
pictures kept there would mean re-reading two and a half megabytes each time one person taps an option.

### If you want it to store things somewhere else

There is no database to swap out, and that is worth explaining rather than just asserting,
because "add a database" is the obvious next thought and it makes this design worse.

**The Durable Object is doing two jobs at once.** It is the storage, and it is also the one
place every vote for a room passes through, which is what makes counting correct without
locks and what lets the room's WebSockets live somewhere. Cloudflare's own framing is that
Durable Objects exist to coordinate between clients *and* to give strongly consistent
storage attached to that same object. A database gives you the second half only.

So the three things someone might actually mean:

**"Use D1 instead."** D1 is a SQL database you query from a Worker. It would hold the
votes, but it cannot hold a WebSocket and it is not a serialization point, so you would
still need a Durable Object for the live screen, and now the count lives in one place and
the room lives in another. Two stores that must agree, to replace one that cannot disagree.
It also costs a round trip per vote where there is currently none. Not recommended, and the
`shared/` modules would not need to change: it is the object, not the arithmetic, that
would be rebuilt.

**"Keep the results after the room dies."** This is what most of the question usually is,
and it needs no database. Results already download as JSON or CSV. If you want that to
happen without remembering, the small version is a webhook: one URL you own, posted the
export to when the presenter ends the session or when the twelve hours run out. That is
about thirty lines in `Room.alarm()` and the close action, it adds one binding to the
self-host config, and it keeps everything else exactly as it is. It is the only change here
I would actually recommend.

**Where the results would go.** If you build that webhook, the receiver is your choice and
it is worth making it deliberately, because the tool's promise that nothing leaves it is
yours to keep or to break:

| Receiver | Fits because | Costs you |
|---|---|---|
| Another Worker in your own account, writing to R2, D1 or KV | you already have the account from deploying this; nothing new is involved | about twenty lines of your own code |
| A self-hosted collector you already run, n8n or Node-RED | nothing leaves machines you administer | only worth it if you already run one |
| A Google Apps Script web app writing to a Sheet | the one a non-technical presenter sets up in ten minutes, and the sheet already exists | the answers go to Google |
| Hosted automation: Zapier, Make, Pipedream | no setup at all | a company sits between a room and its own answers, which is the thing this tool exists to avoid |

Whichever you pick, three sentences on this page stop being true for rooms that use it:
nothing is stored after the session ends, there is no third-party request of any kind, and
the room deletes itself and takes the answers with it. Change them, or you are lying about
your own copy. And the URL is chosen by whoever runs the room, which makes it a
server-side request forgery surface: require `https:`, refuse loopback and private ranges,
do not follow redirects, cap the body and the timeout, and never put the room's admin key
in the payload.

**"Run it without Cloudflare."** That is `npm run serve`, and it is documented above under
Run your own copy. It is not a second implementation: `server/` provides the Durable Object
interface on top of `node:sqlite` and `ws`, and imports `worker/src/` unchanged, so the room
logic, the routing and every SQL statement are the same code. `tests/portable.test.mjs`
fails if `server/` ever grows a copy of the arithmetic, of the storage rules or of the
security policy.

### What is stored, and for how long

Per room: the questions, any picture attached to one, one row per answer, and one row per
device that has answered.
The device row holds an opaque token the browser generated for itself, so that a second
answer replaces the first rather than counting twice. No address, no fingerprint, no
account, nothing that identifies a person. The presenter's key to their own room lives in
their browser's local storage and nowhere else.

## Tests

```bash
npm test          # 121 unit tests, no dependencies, Node's own runner
npm run dev       # in one terminal
npm run live      # 199 end-to-end checks against the running Worker
npm run ui        # 94 checks driving the real pages in a real browser
```

The unit tests cover the parts where a silent mistake would still render: percentages
that must sum to 100, a median that has to be a step someone could have chosen, the
character folding above, the QR encoder against a matrix that was verified once by
decoding it with an independent implementation, the formula guard of the CSV, the start a
vote is timed against, dictionary parity across the three languages including the
placeholders inside each string, and the module graph's version pinning.

`npm run live` covers what only the runtime can answer: storage, the key gate, both kinds of
socket, the server-side clock, the rate limits and the creation throttle. `npm run ui`
covers the wiring: that a set saves, that a room opens, that a phone is never handed the
right answer, that the scoreboard fills, and that a recovery link hands the room to a device
that had nothing.

The suite was checked against thirty-one deliberately planted defects and killed all of
them, including one round of it that killed only sixteen and exposed a test asserting
something it did not mean. A later check written as `A || B` with a `B` that was always true
passed while proving nothing at all, and was hiding a real leak of the right answers to
every phone in the room; it is now two separate assertions, and putting the leak back turns
them red.

The same thing happened to a check on the downloaded word cloud, which asserted that the
file was over two kilobytes. A picture of nothing at all is still a PNG of more than two
kilobytes, so the check passed with the drawing removed. It counts the pixels that are not
the background now, and asserts the image is the box on the screen at exactly twice the
size.

And once more, in the checks that keep the German and the Spanish from addressing the
reader the way the English does. Both were lists of the forms that had already been found:
eleven capitalised Spanish verbs, and three of the cases of the German polite possessive.
Four Spanish strings and one German one sat in the catalogue passing them, including
"Ihren Raum", which the list did not name although it named Ihr and Ihre. The pronouns and
clitics are a class and are matched as one now; the Spanish imperative cannot be, because
it is spelled exactly like a third-person subjunctive, so that half stays a list and says
so. Where "su" or "le" really is a third person, the string is named with who it refers
to, and a test fails if one of those exemptions stops matching, so it cannot outlive the
string it was written for.

A later check earned its keep immediately: nothing a room can type may push the page
sideways, tested with the longest unbroken word each cap allows, on the projector at two
widths and on a phone. It found nine places where one long word ran off the screen, all of
them older than the check.

Two things that went the same way while the picture support was written are worth recording,
because both looked green. A browser check measured an `<img>` before it had decoded, read
its width as zero, and passed an assertion that the picture is at most 1280 pixels across: a
line proving nothing, now waiting for the image to load and requiring a width above zero as
well. And a mutation run reported red for the right test through a broken one: the edit meant
to loosen a regular expression had instead made the file unparseable, so the failure was a
syntax error wearing the defect's clothes. It was redone properly and the defect was caught
on its own terms.

## Run locally

```bash
npm install
npm run dev       # http://127.0.0.1:8788
```

No build step for the browser: the platform serves the files as they are, so what is
deployed is what is in the repository.

## Run your own copy

It runs in two places, and the same test suites pass against both.

**On your own machine**, or a VPS, or anything that runs Node 22.5 or later:

```bash
git clone https://github.com/rijdho/pollen && cd pollen
npm install
npm run serve            # http://127.0.0.1:8788, or set PORT and HOST
```

Rooms live in the process, so restarting it ends them; for a laptop at a workshop that is
usually what you want. `server/` is a platform adapter, not a second implementation: it
provides the Durable Object interface on top of `node:sqlite`, which ships inside Node, and
`ws`, and it imports `worker/src/` unchanged. The room logic, the routing, the rate limits
and all forty-two SQL statements are the same code that runs on Cloudflare.

**On your own Cloudflare account**, which is where a room costs nothing while nobody is in
it and survives a restart:

```bash
npx wrangler login
npx wrangler deploy -c wrangler.self-host.toml
```

That is the whole setup. **There is no database to connect**, no API key to obtain and no
service to sign up for: the rooms are Durable Objects, created inside your own Cloudflare
account on the first deploy, and the two bindings in the config are the only ones this
Worker has. Nothing in the repository points at anybody else's deployment, and the join
and recovery links are built from wherever it is actually running.

It lands on your own `workers.dev` subdomain. To put it on a domain you own, add a `routes`
block like the one in `wrangler.toml` and set `workers_dev = false`.

Two configs is the shape this repository's own notes warn about, so `tests/selfhost.test.mjs`
fails if they drift: every line of the deployed config except the two personal ones must
appear in the self-host one, and the Worker must still ask for no binding beyond the two
Durable Objects.

## Deploy

```bash
npm run deploy    # runs the tests first, then wrangler deploy
```

The Worker serves its own static assets, which means it can send real response headers
rather than a `<meta>` policy, and therefore carries a `Content-Security-Policy` that
starts at `default-src 'none'` and includes `frame-ancestors`. It was verified in a
browser by trying to breach it: an external `fetch`, a font-CDN stylesheet, an external
script, an inline script and a `style` attribute were all blocked, while the same-origin
WebSocket and `element.style` sizing kept working.

Inter is self-hosted. No font CDN is linked here, ever: it would send every visitor's IP
to that host, and a strict `font-src` blocks it silently anyway.

### What is defended, and what is not

Enforced: a Content-Security-Policy starting at `default-src 'none'` with `frame-ancestors`,
HSTS, `nosniff`, `no-referrer` and a `Permissions-Policy` that turns off every device API;
the admin key compared in constant time; every participant input re-checked and folded on
the server; twenty answers a minute per device; five hundred devices and seven hundred
sockets per room; thirty rooms an hour per address; and no third-party request of any kind,
which is verifiable in a browser's network panel rather than taken on trust.

Not defended, deliberately: **who** is answering. See the first caveat below. The tool also
has no bot detection and no CAPTCHA, because both would mean either a third-party script or
a fingerprint, and this page has neither.

One honest wrinkle: a browser cannot set headers on a WebSocket handshake, so the
presenter's key travels in the query string for that one request. It is otherwise sent as a
header. `Referrer-Policy: no-referrer` keeps it out of referrers, but it can appear in edge
logs, which is a real difference from the header path and is written down here rather than
glossed over.

## Caveats

- **The formula guard of the CSV was not tried in a spreadsheet program.** It puts an
  apostrophe before text that starts with `=`, `+`, `-` or `@`. Look at a cell that carries
  text typed by the room before computing with it.
- **A device token is not an identity.** It stops accidental double voting and gives an
  honest count of how many devices answered. Anyone who wants to vote twice can clear
  their browser storage or open a private window, and anyone willing to write a script can
  mint fresh tokens and fill a room to its 500-device ceiling, whether to stuff the result
  or simply to leave no room for anybody else. Rate limits slow that down; they do not stop
  it. There is no way around it without accounts, and accounts are the thing this tool
  exists to avoid. **Do not use it where the result has consequences.** A limit tight
  enough to stop a script would also turn away a lecture hall arriving at once, which is
  the case this exists to serve, so that trade has been made deliberately and in this
  direction.
- **Looking up a room is not rate limited, and that is a deliberate choice.** Guessing a
  code is not realistic: 481,890,304 combinations means about 96 million lookups per hit
  with five rooms live. But nothing stops somebody sending lookups all day, and on a free
  plan that can exhaust the daily request allowance and take the site down for everybody
  until it resets. The obvious defence, an edge rate limit per address, is the wrong one
  here: the whole use case is a room of people behind one campus NAT, all joining in the
  same ten seconds, so a limit tight enough to stop a scanner would refuse a lecture hall.
  Rooms are ephemeral and the failure is a day of unavailability rather than a loss, so
  this is documented rather than defended. A copy that needs the guarantee should run on a
  paid plan or behind its own rate limiting.
- **Anyone with the code can answer.** The code is the only barrier and it is on a screen
  in a public room. It is six characters from a 28-character alphabet, so it cannot
  usefully be guessed from outside, but it is not a secret.
- **Phones do not see the results.** By design, as above. If a room needs everyone to see
  the tally on their own device, this is the wrong tool.
- **A recovery link is the room.** It is not a login, it is the key itself in a URL. Anyone
  who gets hold of it can drive the projector, clear a question or end the session. Send it
  to yourself, not to a channel, and do not put it on a slide.
- **Lose every device, lose the room.** The key lives in local storage and in any recovery
  link you made. There is no account to recover it from, and nobody at the other end can
  restore it.
- **A scoreboard is not an exam.** Names are typed by whoever is holding the phone, one
  device can be handed to someone else, and the device caveat above applies in full. It is
  a game for a room, not an assessment.
- **Only the presenter can attach a picture, and the room cannot.** That is the limit, not
  an unfinished feature. A word-cloud entry that goes wrong is three words the presenter
  reads past; a photograph from an anonymous phone, three metres wide in front of a room,
  is not, and there is nobody to hold accountable for it because audience items carry a
  position number rather than any device identifier, on purpose. Letting the room send
  pictures would mean putting an approval queue in front of every one of them, which is
  the queue that was deliberately removed from word clouds.
- **A picture is re-encoded, so it is not the file you attached.** It is scaled to at most
  1280 pixels and encoded lossily to fit 100 KB. That is right for a photograph or a chart
  and wrong for anything where the pixels are the evidence: do not use it to show a scan
  somebody is meant to read closely, or fine print.
- **A saved set with pictures is large, and the browser's storage is not.** A set of twenty-five
  text questions is tens of kilobytes at most; the same set with a picture on each is more than three
  megabytes, against an origin quota of about five. The tool now says so when a set will not
  fit instead of reporting a save that did not happen, but the remedy is yours: export sets
  to files, which have no quota, and delete the ones you are not using.
- **Moderation is a person, not a filter.** There is no profanity list and no
  classifier. What protects the projector is that someone reads each entry before it
  appears. Leave it on.
- **Twelve hours, then it is gone.** Download the results during or after the session.
  Nothing is recoverable afterwards, including by the person who ran it.
- **A cloud that is full drops words.** When more answers arrive than fit on the screen,
  the least common ones are left out and the screen says how many. They are still in the
  download.
- **Word clouds flatten meaning.** Merging by spelling puts "access" and "Access" in one
  bubble, and leaves "open access" and "access" in two. The size of a word says how often
  it was typed and nothing else.

## License

AGPL-3.0-or-later. Copyright (c) 2026 Ricardo Hartley.

The whole application is served to the browser, so the licence is the only thing that
governs what happens to a copy of it. Section 13 covers use over a network: anyone who
runs a modified version as a service owes its source back to the people using it. Chosen
before the first public commit rather than switched later, because a copy taken under one
licence keeps those terms for good.

The QR encoder in `public/js/vendor/` is Kazuhiko Arase's, under MIT, with its notice
intact.

## Citation

If you use this tool in teaching or in research, please cite it. The metadata is in
`CITATION.cff`, and GitHub's "Cite this repository" button will format it for you.

Archived on Zenodo: concept DOI [10.5281/zenodo.22685893](https://doi.org/10.5281/zenodo.22685893), which always
resolves to the latest version. Cite that one; the version DOIs exist for pinning a
particular snapshot and are listed in the changelog under their own release.
