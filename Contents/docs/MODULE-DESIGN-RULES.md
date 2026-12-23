# Albula Module Design Rules

The rules every module in Albula is built and reviewed against: what goes where on the screen, how controls behave, how
things are worded, and the principles behind them. Each rule says why it exists. A checklist for reviews is at the end.

**What Albula is.** Albula is Ron Kikinis's sandbox for improving the user experience of medical image software: a
desktop application, one double-clickable program like 3D Slicer, built on Steve Pieper's SlicerLive. A **module** is
one panel in the left column (Segmentations, Scenes, Diffusion, …), chosen from the module menu.

**Who it is for.** The surgical resident (Ron, 2026-11-10: "don't forget who your customer is: surgical resident"): a
clinician who needs an answer and knows neither the jargon nor the concepts, for example a neurosurgery resident preparing
a case; and a researcher who wants numbers they can trust (for diffusion, researchers on normal-appearing brains too). Both use the same module. Neither reads
instructions.

**How the rules are used.** Every mockup is checked against this page before it is shown, and says which rules it does
not meet and why. The adversarial reviewer checks every module against it, item by item.

## The foundation: Ron's Rules for Tools

Written for interactive tools in translational clinical research ([RULES-FOR-TOOLS.md](RULES-FOR-TOOLS.md); Kikinis R.,
"Ron's Rules for Tools", 2014, [doi:10.5281/zenodo.22707222](https://doi.org/10.5281/zenodo.22707222)). Every other
rule on this page serves one of these five.

1. **You make it, I break it.** A tool works with workflows its builder never imagined: a case without a tumor, two
   patients loaded at once, a missing scan, a button pressed twice, a window reloaded halfway through.
2. **Your tool does not exist until it works on my laptop with my data.** Until then it is a rumor. Every change is
   tried in the user's own window, on their build.
3. **I am lazy: I do not like to move the mouse or to type.** Few clicks, short pointer travel, good defaults that can
   be overridden. Nothing to press where nothing has to be computed. (Ron, 2026-11-20: this also means little to read;
   see Words, "Sparse first, more on demand".)
4. **No more than one simple parameter.** If setting it takes more than 20 seconds of thought, it will not be set.
   Everything else goes under Advanced.
5. **Make it fast.** Our budget: 30 seconds is fine, a minute is acceptable, past 66 seconds a feature does not ship.
   Past the budget, the work runs in the background (for example when a scan is imported), never slower in the
   foreground. Times are measured on real data and stated.

## Layout of a module

- **Any monitor, any window size, down to a minimum** (Ron, 2026-11-21: "you need a design that can run on different
  monitors with different window sizes. There is a minimum size in pixels below which Albula cannot be used
  meaningfully"). A layout is checked at the large and the small end, not only on Ron's screen. The minimum is not
  measured yet; iPads and iPhones are for later (Ron: "that is for later").
- **Sections with colored bands.** Each section has a colored band at the left of its header, and the color says what
  kind of section it is: **yellow** makes something new (segment, crop, save, merge); **green** is a list of what
  exists; **blue** is the views (a display); **gray** is secondary and starts folded; **orange** is the alarm color, for
  a warning only (Ron, 2026-11-20: "orange is the alarm color"); something running is shown in a neutral color with a
  count. *Why: Ron found the first modules "engineering level interfaces: everything is there, but the
  presentation and organization is inconsistent".*
- **One yellow action per section, in the same place.** The main action is the one yellow button, in the section's last
  row, at the right. Everything else is plain. A display-only module has no yellow at all. *Why: someone moving between
  modules knows where to look.*
- **Advanced is collapsed.** The face of a module holds a few controls with good starting values. Everything else is
  under a collapsed Advanced. *Why: no more than one simple parameter (Rules for Tools).*
- **No fine print on the face.** An explanation is a tooltip (Words: sparse first, more on demand). A state (saved,
  failed, running) is the status line or the button's own label. Advanced holds controls, not prose. *Why: the face has
  to work for someone who never hovers.*
- **A list fits its space, and the person can resize it.** A list in a module is as tall as its rows, until the module
  column would have to scroll. A grip under it drags it taller or shorter, and the height is remembered; a double-click
  on the grip goes back to automatic. Never a fixed height with a scroll bar above empty space. *Ron: "Scrolling is
  mouse work."*
- **Nothing important under a list.** Anything below a list is effectively hidden (Ron, 2026-10-15: "anything under the
  list is effectively hidden"). A list's actions (Export, Show in Finder in an app) and its notes sit above it; actions on one row
  go in that row's ⋯. In a section whose body is a list, this overrides "the yellow in the last row".

## Controls

- **Background work has one place: the jobs icon,** at the right end of the toolbar: gray when nothing runs, neutral with a
  count while work runs (Ron, 2026-11-20; it was orange), plain with a white count after a failure nobody saw; a click shows the list, each job with its
  progress in words.
- **Refused or not saved: said, with what to do.** Anything refused or not saved is said in plain words with what to do,
  never silently; a value from a fixed set is picked from a list in plain words; checks meant for module writers are
  never shown as such (the resident's rule, confirmed by Ron, 2026-11-11). **A full disk is the exception: say what
  happened and what Albula offers, not what the person should do** (Ron, 2026-11-24, 07:27: "You don't know what options
  exist for a user at runtime if the default disk is full. They might have multiple disks ... They might have the ability
  to make space on the disk. I would not be too prescriptive").
- **Every button answers the click.** A pressed button flashes at once. Work that takes more than a moment changes the
  button's own label ("Saving…"), then says the result in the same place ("Saved ✓" or "Not saved"). The status line is
  a second place to say it, never the only one.
- **Work past a few seconds says so, on the 3D view.** Anything that may take more than about two seconds puts one
  banner across the top of the 3D view within a third of a second (`albula/core/frame/working.ts`, `startWork`): what is being
  done, how far (a count, or a moving bar), Stop where the work can be stopped, and its usual time only when that work
  has been measured on this Mac. Facts only. It goes by itself when the work is done; the result is said by the button
  that started it. *Ron, 2026-10-17: "If you need time, you need time. But tell the user that you are working. If you
  don't then the user is left guessing what is going on."*
- **"…" means more is needed.** A button ends in "…" only when its click needs more from the person before anything
  happens: a window, a choice, a question.
- **Pictures with tooltips, as Slicer** (Ron, 2026-11-07: "Slicer uses icons with tooltips to save space"): Wendy Plesniak's
  set (drawn 48 by 48 with 2 px lines), shown at 24 px, every picture the same (`albula/core/frame/frame.css`, `--sl-pic`; Ron, 2026-11-20: "24 is good, use it
  for all icons"; Slicer's icons are about 16, 21-22 and 32 px), 16 or 32 px chosen in Settings › Appearance › Icon size; on a yellow button her
  light set, black lines, for the most contrast (Ron, 2026-11-08). The picture is the place, the arrow the direction
  (out: open; in: save).
- **A picture alone wherever the set has one that fits, its name first in the tooltip** (Ron, 2026-12-22: "Use icons with tooltips
  as much as available"). Words stay where no picture says it, or where two buttons side by side would show the same one. A button
  that works for a moment says so in words while it does ("Saving…", "Saved ✓"), then is a picture again.
- **Visible at arm's length.** A small control (a triangle, ⋯, a pencil, an eye) is never smaller than the text beside
  it, about 12 px; a lone icon is about 16 px. *Ron's test: easily recognizable with your eyes at arm's length from the
  monitor.* **Every fold and pull-down triangle is 15 px in the text color** (the ▾ and ▸ glyphs draw narrow: 5.7 px wide at
  12 px), in the app (`albula/core/frame/frame.css`) and in every mockup (Ron, 2026-11-08, after a 9 px one came back:
  "they look like dots").
- **Names: renamed as the operating system renames, ⋯ for the rest.** Wherever a module shows a name, it is renamed the
  way the computer's own file manager does it (Ron, 2026-11-20: "same as the os"): on a Mac, as the Finder (a click
  chooses; a click on the chosen row's name, or Return, renames); on Windows and Linux, their file managers' way (F2;
  to be read from their own guides). Enter keeps, Esc cancels. A ⋯ button at the end of the row holds every other action,
  Rename among them; a right-click opens the same menu. *Why: what the person already knows; no directions to read.*
- **A final delete asks first, until Undo comes.** Anything that cannot be undone asks before it happens and names what
  goes and from where; "Keep" is the way back. Taking a saved thing out of the view does not ask: it can be loaded again.
  Undo is planned: then a notice with Undo replaces the question (Ron, 2026-11-12; 2026-11-20:
  "undo is in the roadmap. I want it").
- **Keys as in Slicer, on every computer.** Albula runs on Macs, PCs and Linux. A shortcut uses Slicer's key where Slicer
  has one (Ctrl+O, Ctrl+S, Ctrl+W, Ctrl+F; `Docs/user_guide/user_interface.md`, "Mouse & Keyboard Shortcuts"), Ctrl on
  Windows and Linux and ⌘ on a Mac, as Slicer's guide says; the screen names the key of the computer it runs on (Ron,
  2026-11-20).
- **No orange for "not saved".** Unsaved, edited or "placing" is shown by turning the button that resolves it yellow.
  Orange is the alarm color, for warnings only. *Why: orange is foreign to the palette; the yellow button already means "the
  thing to do here".*
- **Shown and hidden are an open eye and the same eye crossed out.** One drawing for every list (`albula/core/frame/eye.ts`); a
  hidden row is said by the crossed-out eye, never by fading the row or the eye. *Ron, 2026-10-31: "In our domain the
  consensus is open eye and closed eye. dimming is not used normally"; then 2026-11-08, choosing between the closed and the
  crossed-out eye: "Albula shown and Albula crossed out".*
- **Every tool shows its mouse and keys.** A tool that answers the mouse or keys in the views (the Segment Editor's tools,
  and any like them) lists each action under its controls: the action on the left (Drag, Shift-click, Option-drag, Esc),
  what it does in a few words on the right, a tooltip on each line saying it in plain words. One shared part draws it
  the same way in every tool: the core's Mouse and keys (`albula/core/keys.ts`, `albula/core/frame/keys-box.ts`;).
  *Ron, 2026-10-31: "we should have
  cheatsheets in every effect to remind the user of modifiers, with tool tips explaining in layperson's terms."*
  **Where (2026-11-22):** a module's list of mouse and keys is in its **Help & Acknowledgment**, not under its controls
  (Ron: *"conceptually keyboard short cut list is help"*; Load / Save's had crowded out its scenes' list).
- **What is not needed now stays out of sight, and can be brought back.** A control that serves only some cases (the
  player that steps through a series' frames, for a diffusion scan) is hidden by default and offered under Advanced.

## Words

- **Sparse first, more on demand.** Text comes in four layers, each only as much as needed: the face says a few words;
  the tooltip says what a thing is, in a sentence; the module's Help says how, briefly; the manual holds the background.
  A mockup follows it too: the drawing speaks, and its notes (which rules it does not meet and why) are short and
  folded. *Ron, 2026-11-20: "When I am saying that I am lazy, I also mean: do not overwhelm me
  with a lot of text. Keep the initial text sparse and offer additional text in tooltips or help or read the docs (a
  progression)." Earlier, 2026-11-08, on the Scenes list: "The descriptions should be shorter and easier to understand from a
  user point of view, the rest can go into the rollover."*
- **Plain language.** Words a doctor understands, on the screen and in tooltips: *Illustration* and *Realistic*, not
  *Drawing* and *Lit*. No project jargon, no file paths, no commands. *Ron: "The messages are cryptic and not
  understandable by a new user."*
- **Tooltips say what, not how.** The first sentence says what the person sees or gets. How it is computed belongs in
  the code's comments. *Ron: "for the tooltips the what is important not the how."*
- **Say what was done, not when.** A result says what it is and which method made it ("Aligned to the T1: rigid,
  normalized gradient fields (Haber and Modersitzki 2006)"), with the details and references in the module's Help.
  Dates, rule numbers and program versions belong to the record and the tooltip. **The exception:**
  where results must be told apart, the row shows the date and time (several crops of one study made the same day; Ron:
  "If I create three on the same day and eventually discard two of them, I want to ensure that I dont have a mess").
- **Times in local time, the offset kept.** A person sees local time, the computer's own, never UTC. What is stored
  (databases, files, records) is local time with its offset, `2026-11-21T10:08-05:00`, never a bare UTC time ending in
  "Z". DICOM objects write local date and time, and Timezone Offset From UTC (0008,0201) when every date and time in the
  object is Albula's own (the offset covers all of them; a scan's study time is in the scanner's zone, which it rarely
  states). *Ron, 2026-11-21: "utc and
  local time is a constant source of confusion ... UTC is convenient for claude and confusing to humans. for humans
  converting to local time is an effort."*
- **The first-time user does not read.** Put things where people look (the top of Downloads, not a subfolder), name
  files by what they are, and give a button rather than a sentence ("Show in Finder"). A message is the fallback, not
  the design. **Not an exception (Ron, 2026-11-15):** a scan that leaves as many files (DICOM as received, one file per
  slice) is one thing at the top of Downloads: its folder, named after the scan, the files inside ("the scan is on the
  top and the files are part of the scan. So it's the same philosopy, not an exception. The motivation is to reduce
  clutter.").
- **One name for each thing.** Names are agreed once (the toolbar, Reformat, Mouse and keys); the screen, the
  Help and the tooltips use them. *Ron, 2026-11-17: "It is also helpful for the help messages."*
- **American spelling; anatomy by TA2.** Color, gray, center, labeled. Anatomical terms follow Terminologia Anatomica 2
  in its US English form ("gray matter", "esophagus").

## Principles

- **The same kind of act works the same way everywhere.** Saving, updating, keeping earlier versions, renaming: once
  learned in one place, it works so in every other (a kept choice of what is shown is saved, updated and versioned
  as a scene is). *Ron, 2026-12-12: "consistent behavior makes it easier to remember functionality."*
- **Follow Slicer's precedent where meaningful.** Where Slicer has a name, a place in the window or a way of doing
  something, Albula follows it, read from Slicer's source; a departure says why. *Ron, 2026-11-17: "We should follow
  Slicer precedence where meaningful. It will help the user feel at home."*
- **Controls live in the module you are in.** Count the places one task makes someone visit. A control that lives
  elsewhere (a view's gear, Settings) is also offered in the module where the work happens.
- **Never design for "single" anything.** Two volumes, two patients, two segmentations, two boxes, two versions of a
  result. Any "the volume" in a design is rework waiting.
- **Leave the data, change the appearance.** Display changes are free. Anything that touches voxels is explicit and
  lossless, and the original acquisition is never changed.
- **Any scale: sizes in voxels, never a fixed length.** Albula is used from electron microscopy to astrophysics. A
  default size, a smallest or largest size, a step, a brush, a margin, a handle is stated in voxels of the data shown,
  and turned into the data's units only for display, with the grid named ("14 voxels ≈ 13.6 mm on this 0.97 mm grid").
  A fixed number of millimeters in an interaction is a bug. Clinical measurements (a distance to a tumor) stay in the
  data's units. *Ron, 2026-09-03: "dimensions are extremely important. People use slicer from microscopy to
  astrophysics"; 2026-09-24: "work in voxels, not mm"; 2026-10-20, on a 2 mm smallest box: "did you forget about scales?
  from astrophysics to electron microscope."* **The exception:
  image-guided therapy.** A tracked tool (a needle, a pointer, a phone standing in for one) moves in real millimeters,
  and its lengths, distances and errors are stated in mm. *Ron, 2026-11-02: "For IGT mm is the correct measure."*
- **Self-contained.** Every step a user needs (make a database, add scans from a folder, outline a tumor) is a button
  in the application, never a script someone runs for them. *Ron: most users have no assistant at hand; the application
  has to stand on its own.*
- **Modular and versioned.** A look, a color table, a processing rule is a numbered version in one place of its own.
  Old versions stay, and every result records the version that made it, so a scientist can rerun a specific version on
  their data.
- **One writer for each piece of state.** Each setting, list or mapping has one place in the code that changes it;
  everything else goes through it. A copy of data is held only while something reads it.
- **Nothing leaves the computer** unless the person asks. "Everything stays on this computer" must be true wherever the
  screen says it.
- **No changing resolution while someone looks.** One picture quality, chosen by the person. Save work by not redrawing
  an unchanged view, never by switching resolution while the view moves: the jumps read as flicker.
- **Built for hundreds.** Lists and drawing stay usable and fast with hundreds of items: morphometric studies place
  hundreds of landmarks.

## Process

- **A mockup first.** Before a menu or panel is rearranged, a mockup is checked against this page and shown to Ron. It
  says which rules it does not meet and why. Code follows his word.
- **Tests for what can be tested.** The rules a module applies (which tracts count as "near", how a number is computed)
  live in plain functions outside the panel, with tests.
- **An adversarial review.** A separate reviewer who did not build it tries to break the module, checks it item by item
  against this page, and writes down what it finds. The builder answers each finding: fixed, disagreed, or deferred.
- **Then the user's own window.** "It does not exist until it works on my laptop with my data": on their laptop, with their data, on a build whose stamp is checked first.

## The checklist

For reviewing a mockup or a module. A "no" is fine when the mockup says why.

- [ ] Works with no lesion, two patients, a missing scan, a second press
- [ ] Tried on the user's machine and data
- [ ] Clicks and places for the main task counted
- [ ] At most one parameter on the face
- [ ] Times measured on real data; past a minute, in the background
- [ ] Sections banded by kind
- [ ] One yellow action per section, last row, right
- [ ] Advanced collapsed
- [ ] No fine print on the face
- [ ] Sparse first: a few words on the face, more in the tooltip, Help, the manual
- [ ] Lists fit their space and can be resized
- [ ] Nothing important under a list: its actions and notes above it, row actions in the row's ⋯
- [ ] Every button answers the click
- [ ] Work past a few seconds shows the working banner on the 3D view: facts only
- [ ] "…" only where more is needed
- [ ] Small controls visible at arm's length
- [ ] Names renamed as the operating system does; ⋯ and right-click menu
- [ ] Final deletes ask first (until Undo)
- [ ] Keys as Slicer's; Ctrl or ⌘ as the computer has
- [ ] Yellow button, not orange, for unsaved
- [ ] What only some cases need is hidden, and can be brought back under Advanced
- [ ] A tool's mouse and keys listed in its Help, with plain tooltips
- [ ] Shown / hidden: the open eye and the crossed-out eye, nothing faded
- [ ] Plain words; tooltips say what; the agreed names
- [ ] Results say what was done and by which method
- [ ] Times shown in local time; stored with their offset, never bare UTC
- [ ] Buttons, not sentences, for the first-time user
- [ ] American spelling; TA2 terms
- [ ] Slicer's name, place and way followed, or the reason said
- [ ] The same kind of act works as it does elsewhere in Albula
- [ ] Controls in the module where the work is
- [ ] Nothing designed for one of anything
- [ ] Data left alone; appearance changed
- [ ] Every step a button in the app
- [ ] Rules versioned; results record the version
- [ ] One writer per piece of state
- [ ] Nothing leaves the computer unasked
- [ ] No resolution changes while looking
- [ ] Usable with hundreds of items
- [ ] Mockup first; tests; adversarial review

---

*For Ron Kikinis; drafted with Claude (Anthropic).*
