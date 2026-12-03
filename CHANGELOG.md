# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [1.11.0]: 2026-12-03

Version DOI: [10.5281/zenodo.24782310](https://doi.org/10.5281/zenodo.24782310)

### Added

- **German and Spanish are back.** 1.10.0 and 1.10.1 were in English only. The two catalogues
  are those of 1.9.0, with the texts written since then written in both: the edit panel, the
  button that restarts the timer and two errors. The tests that keep both from addressing
  the reader are back with them. Two Spanish texts that addressed the reader are written again.
- Assets move to `?v=8`.

## [1.10.1]: 2026-12-03

Version DOI: [10.5281/zenodo.24779484](https://doi.org/10.5281/zenodo.24779484)

### Fixed

- **In a word cloud the tail of a g, p or y could touch the word underneath.** The box kept
  clear around a word was about as tall as a capital letter and did not reach such a tail. It is
  now the ink of the word as the browser measures it, and the word is drawn on its baseline
  inside that box, on the screen and in the downloaded picture. The same answers give another
  arrangement than in 1.10.0.
- The browser suite read the key of its room with a picture under a wrong name, so its request
  to close that room was refused and the room stayed open. On `wrangler dev` the request after
  that refusal was sometimes dropped, which ended the run. The suite now checks that the room
  closes.
- Assets move to `?v=7`.

## [1.10.0]: 2026-12-03

Version DOI: [10.5281/zenodo.24777018](https://doi.org/10.5281/zenodo.24777018)

### Fixed

- **The CSV download wrote text typed by the room as it was.** A written answer, a cloud entry,
  an audience question or a name on the scoreboard that starts with `=`, `+`, `-` or `@` reached the file unguarded, and
  a spreadsheet reads such a cell as a formula. Such text now gets an apostrophe in front and is
  wrapped in quotes (`public/js/shared/csv.js`). Numbers are written as before. The guard was
  not tried in a spreadsheet program.
- **A multiple choice with no answers showed only "No answers yet." on the projected screen,**
  which read as a question without options. The screen now lists the options as bars at zero
  until the first answer arrives.
- **Starting a question again raised the speed bonus of the answers already given.** The room
  kept only the last start of a question, so an answer from before it was paid the whole bonus.
  In the live suite an answer worth 135 points became worth 150. The room now keeps the
  starts of a question, the last ten, and each answer is timed against the start it was given
  under.
- `package.json` said 1.8.0 while the tag said 1.9.0.
- The README said that two words of a cloud never overlap. Their boxes do not, but the tail
  of a g, p or y reaches below its box and can touch the word underneath. The README now
  says so; the layout is unchanged.

### Added

- **"Restart the timer"** on the presenter screen, on a question with a countdown. It starts the
  clock again and deletes no answer. Before, the only way was to go to another question and
  back.
- **"Edit this question"** on the presenter screen, for the question showing. While nobody has
  answered it, its text, its options and its settings can change. Once it has an answer, only
  its text can: a vote stores the position of an option, so a changed option would be read
  under answers given to another. The type, the picture and the place of a question do not
  change. Before, only the right answer of a running question could be corrected.

### Changed

- **A room takes 25 questions, a question 250 characters and an option 100.** They were 20, 200
  and 80. A written answer and the two labels of a scale share the option's limit.
- **The interface is in English only.** The German and the Spanish are removed, with the tests
  that pinned their register; both are in the tag `v1.9.0`. The texts stay in one catalogue, and
  the language switch is drawn again when the catalogue has a second language.
- The abstract in `CITATION.cff` names the address where a hosted instance runs, so the Zenodo record
  leads to it and not only to the repository.
- Assets move to `?v=6`.

Rooms that were open when this version was deployed keep working: a start stored as one number
is read as a list of one.

## [1.9.0]: 2026-09-24

Version DOI: [10.5281/zenodo.22944872](https://doi.org/10.5281/zenodo.22944872)

### Changed

- **The name is capitalised, Pollen,** where a reader meets it: the page title, the header, the README and
  `CITATION.cff`. The repository and the URL stay `pollen`. Assets move to `?v=4`.

- **The footer signs off like every other tool in the family**: author with ORCID, licence,
  source and the concept DOI, in the interface language. Assets move to `?v=3`.

## [1.8.0] - 2026-09-22

Version DOI: [10.5281/zenodo.22895674](https://doi.org/10.5281/zenodo.22895674)

### Added

- **The right answer can be corrected while the room is running.** A key marked
  wrong before anyone joined was, until now, wrong for as long as the room
  lived: questions could be added to a running room but nothing about one could
  be changed. The presenter's tools now carry a panel for the question showing
  now, with a tick box per option and nothing else, and saving it recounts the
  board from the votes already in. Nobody answers again and the standings move,
  because a vote is a set of option indices and the key is read beside it rather
  than stored with it. An emptied key makes the question a poll again and takes
  it out of what the board is counted out of.

  **This is the only part of a live question that can change, and the limit is
  the point rather than the scope of a first version.** Renaming an option would
  leave every vote already cast pointing at a position that now reads
  differently, and the screen would be correct and lying. Removing one would
  drop its votes without a word, because a tally counts only the indices that
  still exist. Neither fails loudly, which is what makes them worse than an
  error: on a projector a quiet undercount looks exactly like a result. A
  question that needs those is cleared and asked again.

  A key is refused on anything that cannot carry one, each with its own reason:
  a type that has no options, and a multiple choice whose last option the room
  writes into, which is the same refusal that question already gets when it is
  written asking for both. The normalising of a key now lives in
  `shared/aggregate.js` and is called from both the question being written and
  the question being corrected, so the two cannot drift.

  Correcting a key is not a reveal. It is still stripped from every phone until
  the presenter reveals it, and a test says so.

## [1.7.0] - 2026-09-21

Version DOI: [10.5281/zenodo.22876205](https://doi.org/10.5281/zenodo.22876205)

### Added

- **A speed bonus on the scoreboard.** A right answer scores a hundred, and on
  a question with a countdown it is worth up to fifty more in proportion to the
  time still on the clock when the vote reached the object. The instant is
  taken where the vote is stored and never from anything a phone says about its
  own clock. A question without a countdown pays nothing, because with no clock
  there is nothing to be fast against, and a room whose quiz is untimed sees
  exactly the board it saw before. The number of right answers is still there,
  under the points, because it is what the room came to find out.
- **The words a word cloud could not fit are now readable.** The screen has
  always said how many were left out; the presenter can now see which, in a
  list that sits with the tools and therefore disappears in full screen. The
  room never reads it: a dropped word is an answer somebody gave, and saying
  "three more did not fit" while nobody can ever see the three was half an
  admission.

### Fixed

- **The rules that keep the Spanish and the German from addressing the reader
  were written for the instances they had already caught.** Four Spanish
  strings passed them in plain sight ("Pregunte algo", "Empiece usted.",
  "Suya", "le quedan {n} preguntas"), and so did the German "Ihren Raum", which
  the list did not name although it named Ihr and Ihre. Two more Spanish
  strings were found by the widened rule. The pronouns and clitics are matched
  as a class now, in any case; the Spanish imperative cannot be, since it is
  spelled exactly like a third-person subjunctive, so that half stays an
  explicit list and says why. Where "su" or "le" really is a third person the
  string is named along with who it refers to, and a test fails if one of those
  exemptions stops matching.
- The browser harness reports what the server answered, not only the status. A
  run died once on a room that would not open and there was nothing in the
  message to say why; the next run passed, and the failure could not be read.

### Notes

- Decided rather than built: audience questions keep their approval queue,
  since one of them is a whole sentence and a cloud entry is one to three
  words. It is no longer an open question in the conventions file.
- 111 unit tests, 174 live checks and 88 browser checks, on the Worker and on
  Node. Three defects were planted for the new checks and each was caught: not
  recording a question's own start, a bonus formula that never pays, and a list
  of dropped words that never appears.

## [1.6.0] - 2026-09-21

Version DOI: [10.5281/zenodo.22875685](https://doi.org/10.5281/zenodo.22875685)

### Added

- **A multiple choice can leave its last option open.** The room then writes an
  answer nobody listed, up to eighty characters, which is the length every
  other option already promises. Spellings are merged exactly as a word cloud
  merges them, so "Coffee", "coffee" and "COFFEE " are one bar labelled the way
  most people wrote it. The written answers are drawn beside the options and
  counted in the same percentages, because a room reading "coffee 40%" next to
  the four answers somebody thought of in advance is reading one chart; what
  marks them apart is that they carry no letter, since a letter exists so
  somebody can call out "B" and nothing can be called out that was not on the
  screen when the room answered.
- The ten commonest written answers are projected and the rest are counted in a
  line beneath, for the same reason everything else here is bounded: the tally
  rides the presenter's socket on every single vote, and the eight fixed
  options were what kept that payload from growing with the room. The download
  is not bounded by anything and carries every written answer, because a
  download is pushed to nobody.
- It cannot be combined with a right answer, and asking for both is refused
  when the question is created rather than quietly resolved. A written answer
  cannot be scored unless somebody judges it, and the scoreboard counts itself.

### Notes

- Written answers are stored as a row of their own beside the row that holds
  the ticks, so every reader of that table which predates them keeps working
  unchanged, and changing your mind can take the text back rather than only
  replace it with other text.
- 105 unit tests, 168 live checks and 81 browser checks, on the Worker and on
  Node. Four defects were planted to prove the new checks are not vacuous:
  throwing the written text away, allowing an open option on a scored question,
  giving a written bar a letter, and never offering the field on the phone.

## [1.5.0] - 2026-09-21

Version DOI: [10.5281/zenodo.22874414](https://doi.org/10.5281/zenodo.22874414)

### Added

- **A word cloud downloads as a picture.** The numbers already came out as JSON
  and as CSV, but the thing a room remembers about a cloud is the drawing, and a
  photograph of a projector is not a file anyone can put in a slide. The button
  is on the cloud and nowhere else, since it is the one export that is about the
  drawing rather than the tally. What it writes is the cloud that was on the
  wall: the same layout, at twice the size, in whichever theme the session ran
  in, with the line about words that did not fit when there were any. One
  function decides where every word goes and how heavily it is drawn, and both
  the projected screen and the file read it, so the picture cannot drift into a
  second opinion about the same answers.
- **A question that has ended still shows its tally on the phones that answered
  it.** Where the presenter chose to share the results, a phone fetched them
  once, at the moment it answered, which is when the numbers are emptiest. When
  the answers were closed or the clock ran out, the panel was replaced wholesale
  by one line saying the question was over: the tally disappeared exactly when it
  became worth reading. It is fetched again at that point, for whoever took part,
  which is at most one more request per person per question and leaves the cost
  model where it was.

### Fixed

- `npm run dev` pins the port again. Wrangler's own default had moved to 8787
  while every harness here reads `POLLEN_BASE` and falls back to 8788, so the
  documented `npm run live` and `npm run ui` invocations were answering nothing
  at all.

### Notes

- `npm run ui` is 77 checks and opens five rooms, one more than before, against
  a creation limit of thirty an hour per address.
- The new browser checks were each shown to fail with the defect they exist to
  catch. One of them did not: a check that the downloaded picture was over two
  kilobytes passed with the drawing removed, because an empty rectangle is still
  a PNG of that size. It counts the pixels that are not the background now.

## [1.4.1] - 2026-09-10

Version DOI: [10.5281/zenodo.22691644](https://doi.org/10.5281/zenodo.22691644)

### Fixed

- **Nothing a room can type pushes the page sideways any more.** One long word
  with no spaces in it, which is what a German compound, a hashtag or a URL is,
  ran off the screen in nine separate places: the label on all three charts, the
  ranking list on the projector and on a phone, an audience question on the
  projected board and in the presenter's own list, the question itself in both
  views, a phone's answer buttons, a rating scale's two end labels and its row
  of steps. On a wall that is a bar running off the edge of the projection; on a
  phone it is a page that slides under a thumb. The cause was the same
  everywhere: a grid or flex item will not shrink below its content unless told
  to, and a word that cannot break will not break.
- **The "Add option" button lines up with the options.** It sat at the card's
  edge while the fields above it were indented by the width of a tick box, which
  read as ragged because it was. An option row now declares its three columns
  once and everything under the list lines up with them.
- An empty `<span>` was being put beside every option's tick box, and `.check` is
  a flex row with a gap, so each one carried half a rem of dead space.

### Changed

- The browser suite gives each run its own client address, as the end-to-end
  suite already did. Without it the creation throttle counted every run against
  one loopback address and the suite became unrunnable after about three runs in
  an hour, reporting it as a page that never loaded rather than as a 429.

### Removed

- Three CSS classes that nothing referenced: `.stage-meta`, `.queue-count` and
  `.cloud-word-count`. Checked one by one against every place a class name is
  assembled at run time, which is where this kind of sweep usually goes wrong.

## [1.4.0] - 2026-09-10

Version DOI: [10.5281/zenodo.22691118](https://doi.org/10.5281/zenodo.22691118)

### Added

- **A question can carry a picture**, on any of the five types: a figure to choose between,
  a photograph to rate, a diagram to name in three words. The presenter attaches it and the
  room does not, which is a limit rather than a missing half: an anonymous photograph three
  metres wide has no moderation story and no accountable author, because audience items
  carry a position number rather than a device token on purpose.
- **The file is rescaled rather than refused.** A four-megabyte photograph off a phone is a
  normal thing to attach, so the browser scales it to at most 1280 pixels and re-encodes it
  at falling quality until it is under 100 KB, preferring WebP. Only an image no quality
  setting will squeeze under the cap is turned away, and the message names that case rather
  than apologising: a slide full of small text, where going lower gives back something
  illegible.
- **A description alongside the picture**, read out by a screen reader and shown if the
  picture does not load. It travels into the results download; the picture does not.

### Changed

- **Saving a question set now reports failure instead of swallowing it.** `decks.js` caught
  every storage error and dropped it, which was harmless while a set was a few kilobytes
  and is not now: a set with a picture on each of twenty questions is nearly three megabytes
  against a browser quota of about five. A presenter would have read "saved on this device",
  closed the tab, and found the set gone the following week. A full store and a browser that
  keeps nothing are now told apart, because the remedies differ.

### Security

- Only JPEG, PNG and WebP are carried, and only as bytes in a `data:` URI. An SVG is refused
  because it is a document rather than a picture, and an address on another host is refused
  because every phone in the room would then fetch it, which is the promise the front page
  makes. The served response takes its type from that allowlist and never from the request,
  with `nosniff` and a policy of its own, so a direct hit on the URL is a picture and cannot
  become a document.

### Performance

- Pictures are stored in a table of their own rather than inside the question. The row
  holding a question is read on every vote, so twenty pictures kept there would have meant
  re-reading two megabytes of them each time one person tapped an option.
- The projected screen fetches its picture over HTTP and caches it, rather than receiving it
  on the socket that carries the tally: one request per question on one device, instead of a
  hundred kilobytes per vote. Phones still receive it inline, at no request at all, because
  their push happens only when the presenter moves.

## [1.3.0] - 2026-09-10

Version DOI: [10.5281/zenodo.22690556](https://doi.org/10.5281/zenodo.22690556)

### Added

- **A presentation mode for the projected screen.** The join block collapses to
  one line once the room has joined, giving back the 28% of the height the code
  and the QR were holding permanently, and full screen drops this page's own
  header, footer and tools as well as the browser's, fading the controls out
  until the mouse moves. Measured rather than eyeballed, and pinned by browser
  checks that compare the header's height before and after.
- **Multiple choice can be drawn as bars, a donut or one dot per answer**, set
  per question. Bars stay the default and the setting says why: from the back of
  a room a length is easier to compare than an angle. The donut and the dots use
  a ramp of the brand with the option letters rather than eight hues, because a
  colour legend is one more thing to read at fifteen metres.

### Documentation

- The committed screenshots were regenerated, because the presenter shots
  predated both changes above and showed a screen the code no longer produces.

## [1.2.0] - 2026-09-10

Version DOI: [10.5281/zenodo.22690076](https://doi.org/10.5281/zenodo.22690076)

### Changed

- **The Spanish and German were translated from the English rather than
  written.** That produced formal address throughout (16 Spanish strings using
  the usted imperative, 29 German ones with Sie, Ihr or Bitte) and calques like
  "Haga una pregunta a una sala y vea llegar las respuestas" or "in the edge of
  Cloudflare's network". Every other tool in the family writes both languages
  without addressing the reader at all: infinitives, impersonal `se`, passives
  and noun phrases. Both catalogues now do the same, and two tests pin it, with
  a third recording that the English addresses the reader on purpose because it
  is the original.

### Documentation

- Records that room lookups are not rate limited and why that is a choice
  rather than an oversight. Guessing a code is infeasible, but a scanner can
  exhaust the free plan's daily allowance; the obvious defence, an edge rate
  limit per address, would refuse a lecture hall behind one campus NAT, which
  is the failure that actually matters. Measured against production rather than
  assumed.

## [1.1.0] - 2026-09-10

Version DOI: [10.5281/zenodo.22686542](https://doi.org/10.5281/zenodo.22686542)

### Added

- **It runs on Node, not only on Cloudflare.** `npm run serve` starts the whole
  tool on any machine with Node 22.5 or later. `server/` is a platform adapter
  rather than a second implementation: it provides the Durable Object interface
  on top of `node:sqlite`, which ships inside Node, and `ws`, and it imports
  `worker/src/` unchanged, so the room logic, the routing, the rate limits and
  every SQL statement are the same code. Proved by running the same suites
  against it: all 137 live checks and all 45 browser checks pass.
- `tests/portable.test.mjs` keeps it that way. It fails if `server/` names an
  application table, mentions any of the tallying or input functions, or holds a
  second copy of the Content-Security-Policy, which it parses from
  `public/_headers` instead of repeating.

## [1.0.0] - 2026-09-10

Version DOI: [10.5281/zenodo.22685894](https://doi.org/10.5281/zenodo.22685894)

### Added

- The README explains what to do if you want the results stored somewhere
  else, and why the answer is not "add a database": the Durable Object is the
  storage and the point every vote passes through, so swapping in D1 leaves
  coordination and the WebSockets homeless and gives you two stores that must
  agree. The variant actually worth having is a webhook, which needs no
  database, and it is written down as not yet built.
- **A clone can now be deployed.** `wrangler.self-host.toml` is the deployed
  config without the custom domain route, so someone who downloads the
  repository gets a working copy on their own Cloudflare account with
  `npx wrangler deploy -c wrangler.self-host.toml` and no editing. There is
  nothing to connect: storage is Durable Objects, created inside their account,
  and the Worker asks for no other binding, no key and no external service.
  `tests/selfhost.test.mjs` pins the two configs against drift and fails if the
  Worker ever grows a binding, because that would be a new setup step for
  everyone running their own.

- First working version: multiple choice, rating scales and word clouds, with a
  six-character room code and a QR code on the projected screen.
- Word-cloud moderation, on by default, so nothing a participant types reaches
  the projector until the presenter approves it.
- English, German and Spanish, auto-detected and switchable, with a light and
  dark theme.
- Rooms delete themselves after twelve hours, and the presenter can end and
  delete one at any point.
- Rate limiting per device inside a room, and a per-address limit on how many
  rooms can be opened in an hour.
- 45 unit tests over the arithmetic, the text folding, the QR encoder, the
  dictionaries and the asset graph, plus a 56-check script that drives a running
  Worker end to end.

### Added

- **The word cloud is a cloud.** Words are packed on a spiral in
  `shared/cloudlayout.js`, never overlapping, sized and weighted by how often
  they were said, some set vertically, and the drawing is cropped to what was
  placed so it fills the screen. The layout is deterministic, which is the
  property that matters: the screen redraws on every vote, and a cloud that
  reshuffled each time would be unreadable however pretty each frame was.
- **Ranking questions.** Two to eight things put in order, reordered on the
  phone with buttons rather than by dragging, which competes with the page's own
  scrolling and loses. The projector shows the average position each option was
  put in.
- **A per-question setting to show the tally on phones too.** Off by default and
  labelled with what it costs: one extra request per person per question, which
  is linear and affordable, where a live feed to every phone would not be.
- **Results download as CSV** as well as JSON.
- **Audience questions.** The room asks, the room supports each other's, and the
  presenter sees them ordered by support. Moderated by default like the word
  cloud. The list is the one thing a phone fetches rather than receives, so a
  room voting on questions does not multiply the message count by its own size.
- **Quiz mode.** Any multiple-choice question can be given a right answer, which
  makes a scoreboard appear for whoever entered a name. Which options are right
  never reaches a phone until the presenter reveals them.
- **Countdowns.** Any question can be timed. The clock is the server's, so it
  cannot be extended by moving a phone's clock.
- **Questions can be added to a room that is already running**, which was the
  first thing anyone wanted mid-session.
- **Saved question sets.** A set is kept on the device and can be exported as a
  JSON file to carry to another machine or keep as a backup, then imported and
  opened as a room in one click. This is what stands in for an account.
- **Recovery links.** A running room can be reopened on another device. The key
  travels in the URL fragment, which browsers never send to a server, and is
  stripped from the address bar once claimed.
- `npm run ui`, an 18-check script that drives the real pages in a real browser:
  what `npm run live` does for the server contract, this does for the wiring.

### Security

- A security pass, done by attacking it rather than by reading it. Adds
  `tests/security.test.mjs` and an injection section to both the live and the
  browser suites: markup and SQL payloads through every text path, forged and
  malformed voter tokens, admin keys that are near misses, question indices that
  are negative, enormous, fractional or SQL, prototype pollution through the
  creation body and through an imported question set, oversized prompts, and a
  body that is not JSON.
- **A word-cloud entry made only of punctuation was accepted and then silently
  dropped.** It folds to an empty merge key, so the tally discarded it while the
  person who sent it saw a success. It is refused at the point of writing now.
- **The admin key is trimmed on both transports.** HTTP strips whitespace around
  a header value but a query string keeps it, so a recovery link copied with a
  stray space worked one way and failed the other. Whitespace can never be part
  of a key, so trimming gives nothing away.
- Recorded rather than fixed, because it is not a flaw: markup payloads are
  stored and returned exactly as typed, and never escaped. The defence is that
  nothing is ever parsed as markup, and the tests assert that rather than
  asserting escaping, which would have gone green with the real defence removed.
  Planting a real `innerHTML` in the presenter view turns the browser checks
  red; with it planted, the Content-Security-Policy still stopped the injected
  handler from running, which is the second layer doing its job.

- **Right answers no longer leave the room object before the reveal.** They were
  being sent to every phone inside the question spec and merely not drawn, which
  put the answer one network panel away from anyone in the room. The test that
  should have caught it was written as `A || B` with a `B` that was always true,
  so it passed while checking nothing; it is now two assertions, and putting the
  leak back turns them red.
- **The public id of an audience question no longer carries the device that
  asked it.** It was `token:seq`, so the list the whole room reads contained a
  stable per-device identifier and two questions from one person were linkable
  by anyone. It is now a plain position within the question.
- `Strict-Transport-Security` added. Cloudflare does not send it unless it is
  switched on in the dashboard, and nothing here had checked; the header now
  lives in `public/_headers` with the rest of the policy so it travels with the
  repository.
- A room now refuses sockets past seven hundred. Without a ceiling, anyone
  holding a room code could open connections by the thousand, and since every
  connection and every pushed message is a billed request, an open room was a
  way to spend the account's daily allowance.
- The README now states plainly what is defended and what is not, including that
  a script can fill a room to its device ceiling and that no rate limit tight
  enough to stop it would leave a lecture hall able to join.

### Changed

- **Corners are less rounded**: 8px on cards and 4px on controls, where the rest
  of the family uses 14px and 9px, and the bars follow that instead of being
  pills. Every other token is unchanged. A fully austere variant was built as a
  prototype, looked at and rejected as too far; this is what survived of it.
- **Language and theme now look like the rest of the family.** Language is a row
  of mono codes with the current one marked, and theme is a single icon button
  that flips light and dark, copied from `orcid-finder` and `fair-repo-audit`
  rather than approximated. They were two native dropdowns, which was the one
  place this tool did not look like its siblings. The three-way theme choice
  goes with them: the family's control is a toggle.
- **A question's type is now a control, not a label.** The editor opened with a
  multiple choice already placed and no way to change it, so the first question
  was whatever the editor happened to start with unless you deleted it and added
  another. Any question can now be switched, and the prompt survives the switch,
  as do the options where both types have them and the countdown and tally
  settings where both types mean the same thing by them.
- The arrows that reorder questions are disabled at the ends. They used to be
  live and do nothing, which is indistinguishable from a broken button, and the
  position number now sits beside the type it belongs to rather than at the
  other end of the row from the buttons that change it.


- **Word cloud entries no longer wait for approval.** They are one to three
  words, already stripped of anything that could reorder or overflow what is
  displayed, and holding each one turned every cloud into a queue the presenter
  worked through while the room waited. The setting is still there per question,
  off unless asked for. Audience questions still wait by default: whole
  sentences are a different risk.

### Fixed

- The setting that shows results on phones explained its own billing model
  instead of what it does: "it costs one extra request per person per question"
  tells a presenter nothing about their room. It now says the results stay on
  the projected screen unless you turn it on, and that each person then sees
  them on their own phone once they have answered. It also says "results"
  rather than "tally". The cost arithmetic moved to the README, where it is
  useful.


- The creation limit charged for attempts that never opened a room, so a run of
  false starts could lock someone out having successfully created nothing. It is
  now charged only on success, the ceiling is thirty an hour rather than ten, and
  the refusal says how many minutes the wait is.
- The button that opens a room stayed live while the request was in flight, so a
  second click opened a second room.
- The home page printed a literal `null` between two cards on any device that
  had not opened a room. Same `append()` trap as the controls bar below, third
  time it has reached a screen, and the check added for the last one did not
  catch it because it had been written for the two pages that happened to be
  open. It now runs over every view, including the home page in both its states
  and the editor, and putting the defect back turns exactly that one red.
- The home page still said free-text answers are held for approval, which
  stopped being true when word clouds started publishing straight to the screen.
  It now says audience questions wait, which is what happens. The same paragraph
  listed three question types when there are five.
- The controls bar printed a literal `null` where the reveal button belongs on a
  question with no right answer. DOM `append()` stringifies its arguments, and
  this was the second time it reached a screen, so there is now an `appendAll()`
  that filters and a browser check that fails on `null`, `undefined`, `false`,
  `NaN` or `[object Object]` appearing as words on either page.
- The approval queue appeared, saying "nothing waiting", under questions that
  never wait for anything.
- The buttons that add a question sat above the list, out of sight of anyone who
  had just finished typing one. They now sit below it, and each question card is
  numbered.

### Changed

- The footer now signs itself the way every other tool in the family does:
  `by @rijdho · AGPL-3.0 · github`, with the author link pointing at
  `rijdho.github.io`, and a test pins it. It previously read "Built by Ricardo
  Hartley" with no link to the hub at all.

- Typography and tokens brought into line with `fair-repo-audit` and
  `coara-action-planner`: headings at weight 800 with -0.02em tracking and
  `text-wrap: balance`, 15px antialiased body text, eyebrows at .14em, and the
  `--track` and `--shadow` tokens the family defines.
- Every number on the projected screen uses tabular figures, so a percentage
  going from 33 to 44 does not change the width of its row while the room
  watches.
- The three charts redrawn: lettered options with the leader picked out, a
  histogram with the mean drawn where it falls, and a centred cloud whose words
  carry weight as well as size.

### Notes

First public release. The DOI badge, the top-level `doi:` in `CITATION.cff` and
the README's Citation section land in the commit after this one, because Zenodo
does not mint a version DOI until it has processed the GitHub release.
