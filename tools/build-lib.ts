// What the version 2 build script and its tests share: where things are by default, and where the build may never write.
// No dependencies (a path helper from the standard library would need the repository's deno.jsonc to be pinned, and this
// file is also run from places where Deno does not find it).

/** A file: URL as a path, with %20 and the like decoded (URL.pathname keeps them). */
/** A path as the URL an import takes: each part encoded, so a folder named with "#", "%" or "?" loads the file it names
 *  (critic of the move, 2026-11-21, finding 13: a plain path broke on "#" and read "a%20b" as "a b"). */
/** THE WINDOW LIBRARY, its version in one place (critic 2026-11-21, piece 4b, finding 5): version 1's app's and the
 *  WebKit checks' WKWebView (window.ts, webkit-face.ts, webkit-release.ts import it from here). */
export const WEBVIEW = "jsr:@webview/webview@0.9.0";

/** The I/O module's id: the one module any module may ask (Ron, 2026-11-22, 15:17, "Yes D"; DECISIONS.md "An I/O module"). */
export const IO_MODULE = "io";

export function fileUrl(path: string): string {
  return "file://" + path.split("/").map(encodeURIComponent).join("/");
}

/** WHAT AN OPENING MAY WRITE IN A DATABASE, read so that a run can say it wrote nothing in the real one (the WebKit scene
 *  check; critic 2026-12-13, finding 6: only the scene folder and the record file were read, while the step's own comment
 *  says an opening may make label copies or working copies): the scene folder, the record file and its two companions,
 *  the label copies, the working copies and the cache, each entry's name, size and modification time. About 34,000
 *  entries for SlicerAlbulaMain (2026-12-13). */
export const DATABASE_WRITTEN_PLACES = ["SlicerAlbula-Scenes", "albula.sqlite", "albula.sqlite-wal", "albula.sqlite-shm", "SlicerAlbula-Labels", "SlicerAlbula-Zarr", "SlicerAlbula-Cache"];

/** One line per entry under `dir`'s DATABASE_WRITTEN_PLACES: its path from `dir`, "folder" or its size, its modification time. */
export async function databaseStamp(dir: string): Promise<string[]> {
  const out: string[] = [];
  const walk = async (p: string, rel: string) => {
    const st = await Deno.lstat(p).catch(() => undefined);
    if (!st) { out.push(`${rel}\tabsent`); return; }
    out.push(`${rel}\t${st.isDirectory ? "folder" : st.size}\t${st.mtime?.getTime()}`);
    if (st.isDirectory) for (const e of (await Array.fromAsync(Deno.readDir(p))).sort((a, b) => a.name.localeCompare(b.name))) await walk(`${p}/${e.name}`, `${rel}/${e.name}`);
  };
  for (const n of DATABASE_WRITTEN_PLACES) await walk(`${dir}/${n}`, n);
  return out;
}

/** The entries that differ between two stamps (added, removed or changed), by their path, once each. */
export function stampChanges(before: string[], after: string[]): string[] {
  const b = new Set(before), a = new Set(after);
  return [...new Set([...after.filter((x) => !b.has(x)), ...before.filter((x) => !a.has(x))].map((x) => x.split("\t")[0]))];
}

/** Whether a Ctrl-C now ends the run through Deno.exit (runFolder). */
let endsAtInterrupt = false;

/** A TEMPORARY FOLDER OF THE RUN, REMOVED AT ITS END AND AT CTRL-C ("No orphans, no zombies"; critic 2026-12-13, finding
 *  12: the scene check's clone of a database was left behind at Ctrl-C). Ctrl-C runs no "unload" by itself; the first
 *  folder made here adds one listener that ends the run with Deno.exit(130), which does (the databases' clone's way since
 *  the second critic of 2026-12-10, finding 10). `drop` removes it at once (again: nothing). */
export async function runFolder(prefix: string): Promise<{ path: string; drop: () => void }> {
  const path = await Deno.makeTempDir({ prefix });
  const drop = () => { try { Deno.removeSync(path, { recursive: true }); } catch { /* gone */ } };
  globalThis.addEventListener("unload", drop);
  if (!endsAtInterrupt) { endsAtInterrupt = true; Deno.addSignalListener("SIGINT", () => Deno.exit(130)); }
  return { path, drop };
}

export function pathOf(url: string | URL): string {
  return decodeURIComponent(new URL(url).pathname).replace(/\/+$/, "") || "/";
}

/** An absolute path with "." and ".." taken out, without looking at the disk. */
export function normalize(path: string, cwd = Deno.cwd()): string {
  const abs = path.startsWith("/") ? path : `${cwd}/${path}`;
  const parts: string[] = [];
  for (const p of abs.split("/")) {
    if (p === "" || p === ".") continue;
    if (p === "..") parts.pop();
    else parts.push(p);
  }
  return "/" + parts.join("/");
}

/** Where a path really leads: its nearest existing folder with every link resolved, plus the rest as given. */
export async function realOrPlanned(path: string): Promise<string> {
  const norm = normalize(path);
  const parts = norm.split("/").filter(Boolean);
  for (let i = parts.length; i >= 0; i--) {
    const head = "/" + parts.slice(0, i).join("/");
    try {
      const real = await Deno.realPath(head);
      const rest = parts.slice(i);
      return normalize(rest.length ? `${real}/${rest.join("/")}` : real);
    } catch (e) {
      if (!(e instanceof Deno.errors.NotFound)) throw e;
    }
  }
  return norm;
}

/** The places the build never writes into, for this home folder. Compared by text only: none of them is opened. */
export function protectedPlaces(home: string): { place: string; why: string }[] {
  return [
    { place: "/Applications", why: "the installed apps" },
    { place: `${home}/.config/slicerlive`, why: "the frozen app's settings, session log, AI models and sharing keys" },
  ];
}

/** Why writing into `real` (a path from realOrPlanned) is refused, or null if it is allowed. */
export function whyRefused(real: string, home: string, extraRefused: string[] = []): string | null {
  const inside = (p: string, folder: string) => p === folder || p.startsWith(`${folder}/`);
  for (const { place, why } of protectedPlaces(home)) if (inside(real, place)) return `${place} holds ${why}`;
  if (real.split("/").some((part) => part.endsWith(".app"))) return "it is inside an app (a folder whose name ends in .app)";
  // The databases and the restricted data: every folder in the home folder whose name starts with these.
  const first = inside(real, home) ? real.slice(home.length + 1).split("/")[0] : "";
  if (/^SlicerAlbula(Databases|Restricted)/.test(first)) return `${home}/${first} holds databases`;
  for (const f of extraRefused) if (inside(real, f) || inside(f, real)) return `it is or holds ${f}`;
  return null;
}

/** The defaults, from where the script sits: <top>/tools/build.ts, the top being version 2's folder (~/Albula-v2 since
 *  2026-11-21: V2-FOLDER.md). Everything is found from there, so the folder can be moved: the checkout in <top>/code, the
 *  builds in <top>/run, the tests' sample data in <top>/data. */
export async function defaults(scriptUrl: string | URL) {
  const tools = await Deno.realPath(pathOf(new URL(".", scriptUrl)));
  const top = tools.slice(0, tools.lastIndexOf("/"));
  // The checkout: <top>/code/SlicerLive, or the one a build run was given (`--repo`), which build.ts passes on to everything
  // it starts (ALBULA_REPO), so the tests and the WebKit checks run that checkout's code, not this one's (seen 2026-11-17,
  // qa/2026-11-17-service-versions.md; again 2026-12-10, ONE-COPY-STAGE-1.md section 7).
  const repo = Deno.env.get("ALBULA_REPO") || `${top}/code/SlicerLive`;
  return { tools, top, repo, src: `${repo}/albula`, out: `${top}/run/build`, data: `${top}/data` };
}

/** What the frozen app's places look like now: every entry under its settings folder (name, size, time) and whether
 *  its signature verifies. Reads the folder's listing and file times only, never a file's contents; writes nothing. */
export const FROZEN_APP = "/Applications/SlicerAlbula Frozen 2026-11-10.app";

export async function frozenSnapshot(home: string): Promise<{ entries: string[]; signature: string }> {
  const root = `${home}/.config/slicerlive`;
  const entries: string[] = [];
  async function walk(dir: string) {
    for await (const e of Deno.readDir(dir)) {
      const p = `${dir}/${e.name}`;
      const st = await Deno.lstat(p);
      entries.push(`${p.slice(root.length + 1)}\t${st.size}\t${st.mtime?.getTime() ?? 0}`);
      if (e.isDirectory) await walk(p);
    }
  }
  try { await walk(root); } catch (e) { if (!(e instanceof Deno.errors.NotFound)) throw e; entries.push("(no folder)"); }
  entries.sort();
  let signature = "no app";
  try {
    await Deno.stat(FROZEN_APP);
    const r = await new Deno.Command("codesign", { args: ["--verify", "--strict", FROZEN_APP], stdout: "null", stderr: "piped" })
      .output();
    signature = r.success ? "verifies" : `DOES NOT VERIFY: ${new TextDecoder().decode(r.stderr).trim()}`;
  } catch (e) {
    if (!(e instanceof Deno.errors.NotFound)) throw e;
  }
  return { entries, signature };
}

/** Is the frozen app running now (its own writes to its folder are then expected)? */
export async function frozenRunning(): Promise<boolean> {
  const r = await new Deno.Command("pgrep", { args: ["-f", FROZEN_APP], stdout: "null", stderr: "null" }).output();
  return r.success;
}

// THE HALVES OF A MODULE (Ron, 2026-11-14: each module a folder with a page/ half and a server/ half, the build checking
// that the page half does not reach into the server half and that the server half reaches another module only through
// the core; 2026-11-16, "A, go ahead": a third folder, shared/, for plain code both halves use; SERVER-CORE.md item 4).
//
// A module is a folder of albula/ other than the core's (core/), the page's frame (page/: it puts the page together, as
// server.ts puts the server together) and the code of others (steve/, vendor/). Its code is in page/, server/ or shared/
// and nowhere else in it. What each may use, by what Deno itself resolves the file's imports to (moduleUses below:
// static, dynamic, re-exported and type-only alike, comments ignored), and by the paths of new URL(…, import.meta.url):
//   page/    no server's code: nothing in a folder named server/, nor server.ts, nor a file named *.server.ts;
//   shared/  neither a page's code nor a server's: no page/ or server/ folder, no core/frame/, no server.ts;
//   server/  its own server/ and shared/, the core (not its frame, core/frame/), the app's list of services' types
//            (catalog.ts, which itself reaches a module only at its server/declaration.ts) and the list of programs
//            (programs.ts). Never another module, never its own page half.
//            The Format repository's server half (io) also the DICOM library, vendor/dcmjs/ (piece 4, part 0).
//   core/    no module at all, tests included (the core has nothing medical in it, SERVER-CORE.md item 1), and not
//            through another file either: the whole chain of its imports is followed (CORE-DESIGN-PLAN.md, seventh draft,
//            piece A1; the slim-core review, qa/2026-12-12-slim-core-review.md, finding 4). Nor the page's assembler
//            (page/), the app's lists of services (catalog.ts, page/catalog.ts), the server's assembler (server.ts), the
//            labels' copy program (label-copies-maker.ts), or any other top-level file but settings.ts and programs.ts.
//            One file is named: core/server/restart.test.ts, whose test of Restart starts the whole server (server.ts).
// THE TOP OF albula/ (piece A1): only the files named in TOP_FILES, and tests; a new program that puts modules together
// is named there first, so it is seen.
// THE PAGE'S FOLDER (piece A1): a file of page/ other than the assembler (main.ts) and tests reaches a module only
// through page/catalog.ts. Two are named: page/catalog.ts itself (the modules' page declarations, types only) and
// page/view-menu-modules.ts (the assembler's list of the modules' right-click lines, each module's page/menu.ts).
// THE ASSEMBLER ITSELF (piece A1, assemblerProblems below): page/main.ts imports from modules only the files listed in
// ASSEMBLER_IMPORTS, asks the catalog itself only what ASSEMBLER_ASKS lists, and through a module's asker only what
// ASSEMBLER_ASKS_THROUGH_MODULES lists; a module's asker is known by its type's import from that module's declaration.
// These lists, TOP_FILES and CORE_MAY_USE_AT_TOP may only get shorter: build.test.ts compares them with the commit that
// made them (A1_LISTS_COMMIT, read from git; critic 2026-12-13, finding 5).
// THE SETTINGS, ONE FILE PER MODULE (Ron, 2026-11-17 morning, v2 DECISIONS, "Each module owns its part of the settings
// file"; critic 2026-11-17, qa/2026-11-17-service-versions.md finding 1: a guard on three functions let a fallback to the
// settings back in): the core's settings.ts (the file's one writer) is used in a module only by that module's own
// server/settings.ts, which says the module's part; and a module's server/settings.ts is used by no file of any module,
// only by what puts the app together (server.ts) and by tests (*.test.ts, *.testing.ts): the server hands the module its
// state. settings.ts itself reaches no module.
// A path built while running (a backquoted path with ${…} in it) is allowed only where its fixed start already leaves
// albula/ (the repository's logic/); anywhere else it is refused, because no check can say where it leads.
export const NOT_MODULES: ReadonlySet<string> = new Set(["core", "page", "steve", "vendor"]);

/** The files that may import a path made while running, each from a fixed start that leaves albula/ for the repository's
 *  own code (logic/, desktop/, render/), and why (critic 2026-11-17, finding 3). A new one is refused until named here. */
const UNSEEN_ALLOWED = new Set([
  "database/server/convert.ts", // version 1's readers, by name from a fixed list (at())
  "database/server/bids.ts", // version 1's BIDS import, the same way
  "load-save/server/dicom-enhanced.ts", // version 1's DICOM writer, the same way
  "database/server/scene-copy.ts", // version 1's scene-to-MRCOM converter and DICOM library, the same way (step 5 piece 8a)
  "database/server/bundle-worker.ts", // the same converter and Steve's MRCOM writer, on the scene file's helper thread (piece 8b)
  "database/server/seg-worker.ts", // version 1's SEG reader and packer, on its helper thread (piece 8b)
  "database/server/open-worker.ts", // Steve's MRCOM reader and version 1's converter, opening a scene's file (piece 8c)
  "database/server/file-scan.ts", // version 1's DICOM image writer, a file's scan put into a database (step 6 piece 4d)
]);
const HALVES = ["page", "server", "shared"];

/** The files at the top of albula/ (besides tests): the server's assembler, the labels' copy program, the app's list of
 *  services, the list of programs and the settings file's writer (piece A1; the review's finding 4: a new top-level file
 *  could use any module). A new one is refused until named here. */
export const TOP_FILES: ReadonlySet<string> = new Set(["server.ts", "label-copies-maker.ts", "catalog.ts", "programs.ts", "settings.ts"]);
/** The top-level files the core may use: the settings file's writer and the list of programs (today core/server/settings.ts
 *  and core/server/trash.ts). */
const CORE_MAY_USE_AT_TOP: ReadonlySet<string> = new Set(["settings.ts", "programs.ts"]);
/** The one core file that may use the server's assembler, directly and through it (piece A1; critic of the sixth draft,
 *  finding 10): Restart's test starts the whole server. */
const CORE_STARTS_SERVER = "core/server/restart.test.ts";

/** THE ASSEMBLER'S IMPORTS FROM MODULES (piece A1): today's 30 files of page/main.ts, a list that may only get shorter
 *  (pieces B1 to B10 move the module work out of the assembler; B10 brings it to MODULE-CHECKLIST.md section 9: each
 *  module's declaration, its offers and one registration file). A file page/main.ts no longer uses must leave the list in
 *  the same commit (assemblerProblems says so), so the list stays tight. */
export const ASSEMBLER_IMPORTS: ReadonlySet<string> = new Set([
  "ai-segmentations/page/asks.ts",
  "ai-segmentations/page/declaration.ts",
  "ai-segmentations/page/open-result.ts",
  "ai-segmentations/page/panel.ts",
  "ai-segmentations/page/requests.ts",
  "database/page/declaration.ts",
  "database/page/offers.ts",
  "load-save/page/declaration.ts",
  "load-save/page/face.ts",
  "load-save/page/sequences-run.ts",
  "scenes/page/declaration.ts",
  "scenes/page/list.ts",
  "scenes/page/offers.ts",
  "scenes/page/open-scans.ts",
  "segmentations/page/declaration.ts",
  "segmentations/page/offers.ts",
  "segmentations/page/open-segmentations.ts",
  "segmentations/page/panel.ts",
  "segmentations/page/scheme.ts",
  "segmentations/page/shading-row.ts",
  "segmentations/shared/anatomy/shading-versions.ts",
  "sequences/page/declaration.ts",
  "sequences/page/panel.ts",
  "sequences/page/player.ts",
  "sequences/page/series-maker.ts",
  "sequences/page/transport.ts",
  "volumes/page/declaration.ts",
  "volumes/page/drag.ts",
  "volumes/page/menu.ts",
  "volumes/page/panel.ts",
]);
/** THE MODULES THAT WERE THERE AT A1 (A1_LISTS_COMMIT, 2026-12-12): those whose files page/main.ts may import are named
 *  in ASSEMBLER_IMPORTS. A MODULE NEW SINCE (CORE-DESIGN-PLAN.md, C3b: "the assembler imports the module's declaration
 *  (types) and its one registration file, as MODULE-CHECKLIST.md section 9 says a new module is added"; first used by
 *  Volume Rendering, 2026-12-16) is let in with those two and nothing else: its page/declaration.ts and its
 *  page/register.ts. NEVER CHANGES (compliance check 2026-12-16, finding 1: unlike the lists below, a name taken off this
 *  one widens the rule, since that module's declaration and registration file would then pass; build.test.ts holds it
 *  equal to the module folders of SlicerLive at A1_MODULES_COMMIT, read from git). */
export const MODULES_AT_A1: ReadonlySet<string> = new Set(["ai-segmentations", "database", "io", "load-save", "scenes", "segmentations", "sequences", "volumes"]);
/** The two files of a module new since A1 that page/main.ts may import. */
/** The SlicerLive commit whose module folders MODULES_AT_A1 names: the last on albula-dev before A1_LISTS_COMMIT
 *  (2026-12-12 23:01). */
export const A1_MODULES_COMMIT = "79f7cff";
export const NEW_MODULE_FILES: readonly string[] = ["page/declaration.ts", "page/register.ts"];

/** THE ASSEMBLER'S OWN ASKS OF THE PAGE'S CATALOG (piece A1; review finding 1: an ask no module declares, so modules.json
 *  does not list it): today's one, "say where a series lies" (page/main.ts, Two Studies' rows), to reach none by piece B7
 *  (Load / Save asks it). May only get shorter, as ASSEMBLER_IMPORTS. */
export const ASSEMBLER_ASKS: ReadonlySet<string> = new Set(["say where a series lies"]);
/** THE ASSEMBLER'S ASKS THROUGH A MODULE'S ASKER (critic 2026-12-13, finding 5b: page/main.ts asked these three through
 *  the Sequences module's asker for the series maker it builds, and nothing counted them): a call of an asker made
 *  for a module (askerFor<…PageAsks>) with the ask's name, in page/main.ts itself. Today's three, to leave with the
 *  series maker's move to its module; may only get shorter, as the two lists above. */
export const ASSEMBLER_ASKS_THROUGH_MODULES: ReadonlySet<string> = new Set(["the scans open now", "read the pictures that document a series", "the segmentations open now"]);
/** THE COMMIT WHOSE LISTS ARE THE LONGEST THEY MAY BE (critic 2026-12-13, finding 5c: a list could grow by one more line
 *  written beside a new import, an edit nobody would see): A1's lists as they were made, Albula-v2 60e9bc7 (2026-12-12).
 *  listsGrown compares today's with them, read from git (build.test.ts); the three asks through the Sequences module's
 *  asker were counted from 2026-12-13 and are compared with their first list. */
export const A1_LISTS_COMMIT = "60e9bc7";

/** What the page's assembler (page/main.ts) does beyond the two lists above, in words; none: [] (piece A1). `uses`: its
 *  uses as moduleUses reads them (types included); `text`: its code. Its own asks are the services named in an
 *  askerFor<DeclaredOnPage<{ … }>>; an asker typed by a module's declared asks (askerFor<…PageAsks>) is the module's, handed
 *  to it. An askerFor typed any other way cannot be read, and is refused. */
export function assemblerProblems(uses: Use[], text: string, lists: { imports?: ReadonlySet<string>; asks?: ReadonlySet<string>; throughModules?: ReadonlySet<string> } = {}): string[] {
  const imports = lists.imports ?? ASSEMBLER_IMPORTS, asks = lists.asks ?? ASSEMBLER_ASKS, through = lists.throughModules ?? ASSEMBLER_ASKS_THROUGH_MODULES;
  const problems: string[] = [];
  const fromModules = new Set(uses.filter((u): u is string => typeof u === "string").filter((u) => { const t = u.split("/"); return t.length > 1 && !NOT_MODULES.has(t[0]); }));
  for (const u of [...fromModules].sort()) {
    if (imports.has(u)) continue;
    // A module new since A1: its declaration and its one registration file (C3b), nothing else.
    const [m, ...rest] = u.split("/");
    if (!MODULES_AT_A1.has(m)) {
      if (!NEW_MODULE_FILES.includes(rest.join("/"))) problems.push(`page/main.ts uses ${u}: a module new since ${A1_LISTS_COMMIT} is put together by the assembler through two files only, its ${NEW_MODULE_FILES.join(" and its ")} (MODULE-CHECKLIST.md section 9); give the rest of its work to its registration.`);
      continue;
    }
    problems.push(`page/main.ts uses ${u}: the assembler's imports from modules are held to today's list (ASSEMBLER_IMPORTS in tools/build-lib.ts), which may only get shorter; give the module's work to the module, through its declaration, its offers or its registration.`);
  }
  for (const u of [...imports].sort()) {
    if (!fromModules.has(u)) problems.push(`ASSEMBLER_IMPORTS in tools/build-lib.ts names ${u}, which page/main.ts no longer uses: take it off the list in the same commit, so the list only gets shorter.`);
  }
  // The code without its comments (a comment naming an ask is no ask); strings are kept.
  const code = text.replace(/\/\*[\s\S]*?\*\//g, "").split("\n").map((l) => l.replace(/(^|[^:"'`])\/\/.*$/, "$1")).join("\n");
  const own = new Set<string>();
  // A MODULE'S DECLARED ASKS ARE KNOWN BY WHERE THEY COME FROM, not by their name alone (critic 2026-12-13, finding 5a: a
  // type of the assembler's own named …PageAsks passed as a module's): a …PageAsks imported into page/main.ts from a
  // module's page/declaration.ts, under its own name.
  const modulesAsks = new Set<string>();
  for (const m of code.matchAll(/import\s+(?:type\s+)?\{([^}]*)\}\s*from\s*["']\.\.\/([\w-]+)\/page\/declaration\.ts["']/g)) {
    if (NOT_MODULES.has(m[2])) continue;
    for (const part of m[1].split(",")) {
      const t = /^\s*(?:type\s+)?(\w+)\s*(?:as\s+(\w+))?\s*$/.exec(part);
      if (t && /PageAsks$/.test(t[1]) && (!t[2] || t[2] === t[1])) modulesAsks.add(t[1]);
    }
  }
  // The names an asker made for a module is kept under (const x = services.askerFor<…PageAsks>()), to count the
  // assembler's own asks through it (finding 5b). Known limit: an asker handed on under another name inside page/main.ts
  // is not followed.
  const moduleAskers: string[] = [];
  const throughNow = new Set<string>();
  for (const m of code.matchAll(/askerFor\s*</g)) {
    // The type between the angle brackets, nested ones included.
    let depth = 1, i = m.index! + m[0].length;
    const start = i;
    for (; i < code.length && depth > 0; i++) { if (code[i] === "<") depth++; else if (code[i] === ">") depth--; }
    const type = code.slice(start, i - 1).trim();
    if (/^[A-Za-z]\w*PageAsks$/.test(type)) {
      if (!modulesAsks.has(type)) { problems.push(`page/main.ts makes an asker typed ${type}, which it does not import from a module's page/declaration.ts under that name: a module's asker is typed by the asks its declaration lists; the assembler's own asks are written DeclaredOnPage<{ "what it does": N }>.`); continue; }
      // A module's declared asks: its asker, handed to it; one called here at once is the assembler asking through it.
      const after = /^\s*\(\s*\)\s*\(\s*["'`]([^"'`]+)["'`]/.exec(code.slice(i));
      if (after) throughNow.add(after[1]);
      const kept = /(?:const|let|var)\s+(\w+)\s*(?::[^=]+)?=\s*[\w.]*$/.exec(code.slice(Math.max(0, m.index! - 200), m.index!));
      if (kept) moduleAskers.push(kept[1]);
      continue;
    }
    const declared = /^DeclaredOnPage\s*<\s*\{([\s\S]*)\}\s*>$/.exec(type);
    if (!declared) { problems.push(`page/main.ts makes an asker typed ${type}, which the build cannot read: a module's asker is typed by its declared asks (…PageAsks); the assembler's own asks are written DeclaredOnPage<{ "what it does": N }>.`); continue; }
    for (const n of declared[1].matchAll(/["']([^"']+)["']\s*:/g)) own.add(n[1]);
  }
  for (const a of [...own].sort()) {
    if (!asks.has(a)) problems.push(`page/main.ts asks the page's catalog for “${a}” itself: the assembler's own asks are held to today's list (ASSEMBLER_ASKS in tools/build-lib.ts), which may only get shorter; the module that needs the answer declares the ask.`);
  }
  for (const a of [...asks].sort()) {
    if (!own.has(a)) problems.push(`ASSEMBLER_ASKS in tools/build-lib.ts names “${a}”, which page/main.ts no longer asks: take it off the list in the same commit, so the list only gets shorter.`);
  }
  for (const name of moduleAskers) {
    for (const m of code.matchAll(new RegExp(`(?<![\\w.])${name}\\s*\\(\\s*["'\`]([^"'\`]+)["'\`]`, "g"))) throughNow.add(m[1]);
  }
  for (const a of [...throughNow].sort()) {
    if (!through.has(a)) problems.push(`page/main.ts asks “${a}” itself, through an asker made for a module: the assembler's asks through a module's asker are held to today's list (ASSEMBLER_ASKS_THROUGH_MODULES in tools/build-lib.ts), which may only get shorter; hand the asker to the module that needs the answer.`);
  }
  for (const a of [...through].sort()) {
    if (!throughNow.has(a)) problems.push(`ASSEMBLER_ASKS_THROUGH_MODULES in tools/build-lib.ts names “${a}”, which page/main.ts no longer asks: take it off the list in the same commit, so the list only gets shorter.`);
  }
  return problems;
}

/** A1'S LISTS ONLY GET SHORTER (critic 2026-12-13, finding 5c): what each of today's lists holds that the same list did not
 *  hold at A1_LISTS_COMMIT, in words; none: []. `then`: the lists as that commit's build-lib.ts wrote them (listsIn). */
export function listsGrown(now: Record<string, ReadonlySet<string>>, then: Record<string, ReadonlySet<string>>): string[] {
  const out: string[] = [];
  for (const [name, list] of Object.entries(now)) {
    const was = then[name];
    if (!was) { out.push(`${name} in tools/build-lib.ts could not be read as it was at ${A1_LISTS_COMMIT}.`); continue; }
    for (const x of [...list].sort()) if (!was.has(x)) out.push(`${name} in tools/build-lib.ts names ${x}, which it did not name at ${A1_LISTS_COMMIT}: the list may only get shorter.`);
  }
  return out;
}

/** The sets of strings build-lib.ts's text writes as `NAME: ReadonlySet<string> = new Set([...])`, by name (for listsGrown). */
export function listsIn(text: string): Record<string, ReadonlySet<string>> {
  const out: Record<string, ReadonlySet<string>> = {};
  for (const m of text.matchAll(/(?:export\s+)?const\s+(\w+)\s*:\s*ReadonlySet<string>\s*=\s*new Set\(\[([\s\S]*?)\]\)/g)) {
    out[m[1]] = new Set([...m[2].matchAll(/"([^"]*)"/g)].map((x) => x[1]));
  }
  return out;
}

/** What a file uses: each path relative to albula/ ("/" between parts); null for a file outside albula/; or
 *  { built: "<fixed start>" } for a path made while running. */
export type Use = string | null | { built: string } | { unseen: string };

/** Each crossing found, as a sentence; none: []. `rel`: the file's path inside albula/. */
export function halvesProblems(files: { rel: string; uses: Use[] }[]): string[] {
  const problems: string[] = [];
  const say = (rel: string, target: string, why: string) => {
    const s = `${rel} uses ${target}: ${why}.`;
    if (!problems.includes(s)) problems.push(s); // one sentence for a file's every use of one file
  };
  // Said after the crossings, so a file's crossings keep their order (piece A1): what the core reaches through another
  // file, then the top-level files not named.
  const chained: string[] = [], unnamed: string[] = [];
  const usesOf = new Map(files.map((f) => [f.rel, f.uses]));
  const moduleOf = (u: string) => { const t = u.split("/"); return t.length > 1 && !NOT_MODULES.has(t[0]) ? t[0] : undefined; };
  for (const { rel, uses } of files) {
    const parts = rel.split("/");
    const top = parts[0];
    const isModule = parts.length > 1 && !NOT_MODULES.has(top);
    const half = isModule ? parts[1] : undefined;
    if (isModule && !(parts.length > 2 && HALVES.includes(half!))) {
      problems.push(`${rel} is in the ${top} module but in none of its page/, server/ or shared/ folders: a module's code goes in one of the three.`);
      continue;
    }
    const aTestFile = /\.(test|testing|solo)\.ts$/.test(rel);
    if (parts.length === 1 && !aTestFile && !TOP_FILES.has(rel)) {
      unnamed.push(`${rel} is a file at the top of albula/ that the build does not name (${[...TOP_FILES].join(", ")}, and tests): a module's code goes in its folder, the core's in core/; a new program that puts modules together is named in TOP_FILES (tools/build-lib.ts) first.`);
    }
    // THE CORE'S WHOLE CHAIN (piece A1): what a core file reaches through the files it may use (the core, Steve's, others'
    // code, settings.ts, programs.ts) is followed to the end; a module found on the way is said with the file it came
    // through. A direct use is said below, as before.
    if (top === "core" && rel !== CORE_STARTS_SERVER) {
      const seen = new Set<string>([rel]);
      const queue: { file: string; via: string }[] = [];
      const allowed = (u: string) => { const t = u.split("/"); return t[0] === "core" || t[0] === "steve" || t[0] === "vendor" || CORE_MAY_USE_AT_TOP.has(u); };
      for (const u of uses) if (typeof u === "string" && allowed(u) && !seen.has(u)) { seen.add(u); queue.push({ file: u, via: u }); }
      for (let i = 0; i < queue.length; i++) {
        const { file, via } = queue[i];
        for (const u of usesOf.get(file) ?? []) {
          if (typeof u !== "string" || seen.has(u)) continue;
          seen.add(u);
          const t = u.split("/");
          const s = `${rel} uses ${u} through ${via}: the core uses no module, not even through another file (the whole chain of its imports is checked).`;
          if (moduleOf(u) || t[0] === "page" || (t.length === 1 && !CORE_MAY_USE_AT_TOP.has(u))) { if (!chained.includes(s)) chained.push(s); }
          else if (allowed(u)) queue.push({ file: u, via });
        }
      }
    }
    for (const u of uses) {
      if (u === null) continue; // outside albula/ (the repository's logic/, Steve's packages)
      if (typeof u === "object" && "unseen" in u) {
        // Tests, and the few files whose path is made from a fixed start that leaves albula/ (UNSEEN_ALLOWED), may.
        if (!aTestFile && !UNSEEN_ALLOWED.has(rel) && top !== "steve" && top !== "vendor") {
          say(rel, `an import whose path is made while running (import(${u.unseen}…))`, "no check can say what it reaches; write the path out");
        }
        continue;
      }
      if (typeof u === "string" && u.startsWith("vendor/dcmjs/") && !rel.startsWith(`${IO_MODULE}/server/`)) {
        // THE DICOM LIBRARY, THE FORMAT REPOSITORY'S SERVER ALONE (piece 4, part 0; its critic, findings 2-4: through shared
        // code, the core or io's own shared code it reached other modules and the page): any other file, of any kind, is
        // refused, so no route around it is left.
        say(rel, u, "the DICOM library (vendor/dcmjs/) is used only by the Format repository's server half (io/server/); ask it for what DICOM is needed");
        continue;
      }
      if (typeof u === "string") {
        // THE SETTINGS (critic 2026-11-17, finding 3: through the core, a test helper, or a top-level file): the writer
        // only in a module's own server/settings.ts and in tests; a module's server/settings.ts only in server.ts and in
        // tests; a test's helper only in tests.
        if (u === "settings.ts" && !aTestFile && !/^[^/]+\/server\/settings\.ts$/.test(rel)) {
          say(rel, u, "the settings file's writer is used only in a module's own server/settings.ts");
          continue;
        }
        if (/^[^/]+\/server\/settings\.ts$/.test(u) && !NOT_MODULES.has(u.split("/")[0]) && !aTestFile && rel !== "server.ts" && rel !== u) {
          say(rel, u, "a module's settings are read and written only in its server/settings.ts, which only the server (server.ts) and the tests use; the module is handed its state");
          continue;
        }
        if (/\.(test|testing)\.ts$/.test(u) && !aTestFile) {
          say(rel, u, "a test's helper is used only by tests");
          continue;
        }
      }
      if (typeof u === "object") {
        if (isModule || top === "core" || rel === "catalog.ts" || rel === "programs.ts" || rel === "settings.ts") {
          say(rel, `a path made while running (\`${u.built}…\`)`, "it stays inside albula/, where no check can say what it reaches; name the file whole");
        }
        continue;
      }
      const t = u.split("/");
      const tModule = t.length > 1 && !NOT_MODULES.has(t[0]) ? t[0] : undefined;
      const inServer = t.includes("server") || u === "server.ts" || u.endsWith(".server.ts");
      const inPage = (t.length > 1 && t.includes("page")) || u.startsWith("core/frame/");
      if (top === "core" && tModule) say(rel, u, "the core uses no module (it has nothing medical in it)");
      else if (top === "core" && t[0] === "page") say(rel, u, "the core uses nothing of the page's assembler (page/), which puts the modules together");
      else if (top === "core" && t.length === 1 && !CORE_MAY_USE_AT_TOP.has(u) && !(u === "server.ts" && rel === CORE_STARTS_SERVER)) {
        say(rel, u, "the core uses no top-level file but settings.ts and programs.ts (the others put modules together)");
      }
      else if (top === "page" && rel !== "page/main.ts" && rel !== "page/catalog.ts" && !aTestFile && tModule) {
        // THE PAGE'S FOLDER (piece A1): through page/catalog.ts only; the right-click lines' list, each module's page/menu.ts.
        if (!(rel === "page/view-menu-modules.ts" && t.length === 3 && t[1] === "page" && t[2] === "menu.ts")) {
          say(rel, u, `a file of the page's folder other than the assembler (page/main.ts) reaches a module (${t[0]}) only by asking the page's catalog of services`);
        }
      }
      else if (rel === "catalog.ts" && tModule && !(t.length === 3 && t[1] === "server" && t[2] === "declaration.ts")) {
        say(rel, u, "the app's list of services reaches a module only at its declaration (server/declaration.ts)");
      } else if ((rel === "programs.ts" || rel === "settings.ts") && tModule) say(rel, u, `${rel} is read by every server half, so it uses no module`);
      else if (rel === "page/catalog.ts" && tModule && !(t.length === 3 && t[1] === "page" && t[2] === "declaration.ts")) {
        say(rel, u, "the page's list of services reaches a module only at its page declaration (page/declaration.ts)");
      } else if (half === "page" && inServer) say(rel, u, "a module's page half may not use a server's code (it runs in the browser)");
      else if (half === "page") {
        // THE PAGE HALVES THROUGH THE CORE (Ron, 2026-11-17 morning, "The page halves also reach other modules only
        // through the core": "A"): another module only by asking the page's catalog of services.
        const own = t[0] === top && (t[1] === "page" || t[1] === "shared");
        const core = t[0] === "core";
        if (own || core || u === "page/catalog.ts") continue;
        if (tModule) say(rel, u, `a module's page half reaches another module (${t[0]}) only by asking the page's catalog of services`);
        else say(rel, u, "a module's page half uses only its own page/ and shared/, the core and page/catalog.ts");
      }
      else if (half === "shared" && (inPage || inServer)) say(rel, u, "a module's shared code may use neither a page's code nor a server's");
      else if (half === "shared" && tModule && tModule !== top) {
        // (Critic 2026-11-17, qa/2026-11-17-module-switching.md finding 4: another module's shared code, re-exported
        // through one's own, reached a page half unchecked.)
        say(rel, u, `a module's shared code uses no other module (${tModule}): another module is reached only through the catalogs`);
      }
      else if (half === "server") {
        const own = t[0] === top && (t[1] === "server" || t[1] === "shared");
        const core = t[0] === "core" && !u.startsWith("core/frame/");
        const app = u === "catalog.ts" || u === "programs.ts" || (u === "settings.ts" && rel === `${top}/server/settings.ts`);
        // THE DICOM LIBRARY (dcmjs, vendor/dcmjs/, someone else's, unchanged): the Format repository's server half's alone (Ron,
        // 2026-11-22, 15:17, "Yes D": format code in one module; SCORES-PLAN.md piece 4, part 0; every other use is refused above).
        const library = top === IO_MODULE && t[0] === "vendor" && t[1] === "dcmjs";
        if (own || core || app || library) continue;
        if (t[0] === top) say(rel, u, "a module's server half may not use its own page half");
        else if (tModule) say(rel, u, `a module's server half reaches another module (${t[0]}) only by asking the core's catalog of services`);
        else say(rel, u, "a module's server half uses only its own server/ and shared/, the core, catalog.ts and programs.ts");
      }
    }
  }
  problems.push(...chained, ...unnamed);
  return problems;
}

/** Deno's import graph of `files`, read in ONE `deno info` of a root that imports them all, not one per file (the tests
 *  made faster, step 1, TESTS-FASTER-PLAN.md: each Deno start is the slow part of a build, about 265 per build). Each file's
 *  own entry, its dependencies as Deno resolves them, is the same as from a run on that file alone: compared on all 245
 *  files of albula/ on 2026-11-21, none differed; 0.2 s against 18.9 s. A file Deno cannot read or parse is passed over here,
 *  as a run on it alone was (Deno answers with an error in its entry, which was never read): the type check then stops the
 *  build in its words (critic 2026-11-21, qa/2026-11-21-tests-step-1.md finding 1: refusing it here crashed the build). */
export async function importGraph(files: string[]): Promise<Map<string, { dependencies?: { code?: { specifier: string }; type?: { specifier: string } }[] }>> {
  const out = new Map<string, { dependencies?: { code?: { specifier: string }; type?: { specifier: string } }[] }>();
  if (!files.length) return out;
  const root = await Deno.makeTempFile({ prefix: "albula import graph ", suffix: ".ts" });
  try {
    const url = (f: string) => { const u = new URL("file:///"); u.pathname = f; return u.href; };
    await Deno.writeTextFile(root, files.map((f) => `import ${JSON.stringify(url(f))};`).join("\n") + "\n");
    const r = await new Deno.Command(Deno.execPath(), { args: ["info", "--json", "--no-config", "--no-remote", root], stdout: "piped", stderr: "piped" }).output();
    if (!r.success) throw new Error(`deno info of ${files.length} files: ${new TextDecoder().decode(r.stderr)}`);
    const info = JSON.parse(new TextDecoder().decode(r.stdout)) as {
      modules: { specifier: string; dependencies?: { code?: { specifier: string }; type?: { specifier: string } }[] }[];
    };
    const wanted = new Set(files);
    for (const m of info.modules) {
      if (!m.specifier.startsWith("file://")) continue;
      const path = decodeURIComponent(new URL(m.specifier).pathname);
      if (!wanted.has(path)) continue;
      out.set(path, m);
    }
  } finally {
    await Deno.remove(root).catch(() => {});
  }
  return out;
}

/** What each file uses (for halvesProblems): its imports as Deno resolves them (`codeOnly`: those that run, not those
 *  imported for their types only) (`deno info`, the method of albula/'s names.test.ts; all files in one run, importGraph),
 *  and the paths of new URL(…, import.meta.url), which Deno does not follow (a worker's file). `src`: albula/'s path;
 *  `files`: the .ts files to look at, by path. */
export async function moduleUses(src: string, files: string[], opts: { codeOnly?: boolean } = {}): Promise<{ rel: string; uses: Use[] }[]> {
  const inside = (path: string): Use => path.startsWith(`${src}/`) ? path.slice(src.length + 1) : null;
  const graph = await importGraph(files);
  const one = async (file: string) => {
    const me = graph.get(file);
    const uses: Use[] = [];
    for (const d of me?.dependencies ?? []) {
      for (const target of opts.codeOnly ? [d.code?.specifier] : [d.code?.specifier, d.type?.specifier]) {
        if (target?.startsWith("file://")) uses.push(inside(decodeURIComponent(new URL(target).pathname)));
      }
    }
    // What Deno does not follow: new URL("…", import.meta.url), and a backquoted path with ${…} (in import() or new URL()).
    const text = await Deno.readTextFile(file);
    const dir = file.slice(0, file.lastIndexOf("/"));
    for (const m of text.matchAll(/new\s+URL\s*\(\s*(["'`])(\.\.?\/[^"'`$]*)\1\s*,\s*import\.meta\.url/g)) {
      uses.push(inside(normalizePath(`${dir}/${m[2]}`)));
    }
    for (const m of text.matchAll(/(?:\bimport\s*\(|new\s+URL\s*\()\s*`(\.\.?\/[^`$]*)\$\{/g)) {
      const start = normalizePath(`${dir}/${m[1]}`);
      if (start.startsWith(`${src}/`) || start === src) uses.push({ built: m[1] });
    }
    // An import whose path is not written out at all (a name, a call), which neither Deno nor the lines above can follow
    // (critic 2026-11-17, qa/2026-11-17-settings-by-module.md finding 3: `await import(where)` reached another module's
    // settings unseen). Comments are left out; `import(new URL("…", import.meta.url).href)` is written out.
    for (const line of text.split("\n")) {
      const code = line.replace(/\/\/.*$/, "");
      if (/^\s*\*/.test(code)) continue;
      for (const m of code.matchAll(/\bimport\s*\(\s*(?!["'`)]|new\s+URL\s*\(\s*["'`])([^)\n]{0,40})/g)) uses.push({ unseen: m[1].trim() });
    }
    return { rel: file.slice(src.length + 1), uses };
  };
  return await Promise.all(files.map(one));
}

/** "/a/b/../c/./d" → "/a/c/d" (no file is opened). */
function normalizePath(p: string): string {
  const out: string[] = [];
  for (const s of p.split("/")) {
    if (s === "" || s === ".") continue;
    if (s === "..") out.pop(); else out.push(s);
  }
  return `/${out.join("/")}`;
}

// THE DECLARATIONS (Ron, 2026-11-10: every module ships a short declaration; "every build checks that a module's declared
// needs match exactly what it uses"; 2026-11-16: services "posted by what they do", one central place, versioned; and
// "A": read by the build now, by Albula at start once switching modules on and off is built; SERVER-CORE.md item 5).
// A module's declaration is its server/declaration.ts: what it offers (an export named …Offers, each service
// `"what it does": { version: N; what: "…"; run: … }`) and what it asks for (an export named …Asks, each
// `"what it does": N`). Both are read as the language reads them (Deno's own reader, `deno doc`), and the code is read
// for the services' names by Deno's own parser (`deno lint` with a rule of ours), so comments, formatting, quotes,
// constants and aliases do not matter (critic 2026-11-16, fifth round, findings 2, 3, 5).
//
// THE TYPE CHECK refuses what it can: a module is given only an asker typed by its declared asks (catalog.ts Asker), so
// an ask not declared, or at a version not declared, does not compile; a declared ask at a version not offered does not
// compile (Declared); a module's poster takes every service it declares, with the declared sentence and version. The
// build refuses, in words, what the types cannot see:
//   - a declaration it cannot read (it says which part);
//   - a service two modules offer;
//   - an ask no module offers, or at another version than the one offered, or of the module itself;
//   - an ask declared whose name the module's code (its server/ and shared/ folders, tests and the declaration left
//     out) never names ("match exactly");
//   - a service's name in a module's code that it neither asks for nor offers (an ask through something other than its
//     own asker);
//   - a module that names services without a declaration;
//   - offers that the app's list (catalog.ts `Catalog`) does not gather, by the module's own …Offers;
//   - offers that the server (server.ts) never posts: it does not run the module's server/offers.ts (the type check
//     then also refuses a posting never called: core/services.ts ready);
//   - ONE LEVEL DEEP (Ron, 2026-11-11: "dependence: A, one level"; how it is held, 2026-11-16, 19:1x: "Yes. Your
//     recommendation"): a module that offers services may not itself ask for any, so no ask can lead to a second. By
//     module for now, stricter than the rule; service by service (each offered service declaring what it asks) the day
//     a module needs both. THE ONE EXCEPTION (Ron, 2026-11-22, 15:17, "Yes D"): any module may ask the I/O module (`io`),
//     which asks nobody (IO_MODULE).

/** A module's declaration as read: its …Offers and …Asks (each name with its version), or what could not be read. */
export interface ReadDeclaration { offersName?: string; offers?: Map<string, number>; asks?: Map<string, number>; unreadable: string[];
  /** The module's name for people (an export named …Title, a text: `export type DatabaseTitle = "Databases"`), read for
   *  Settings › Modules and the list of modules the server reads at start (Ron, 2026-11-10: "a short declaration that
   *  Albula reads before running any of its code"). */
  title?: string;
  /** THE ASKS IT CAN DO WITHOUT (Ron, 2026-11-21, "B": Load / Save keeps working when Segmentations is switched off): an
   *  export named …AsksIfRunning, a name or names in quotes joined by |, each one of its …Asks. A module offering only
   *  these is not one it needs: switching that module off leaves this one running, and its ask says why in words. */
  optional?: Set<string> }

// deno-lint-ignore no-explicit-any
type DocType = { kind: string; repr?: string; value?: any };

/** Reads a module's declaration with Deno's own reader (`deno doc --json`). */
export async function readDeclaration(file: string): Promise<ReadDeclaration> {
  const r = await new Deno.Command(Deno.execPath(), { args: ["doc", "--json", "--no-lock", file], stdout: "piped", stderr: "piped" }).output();
  if (!r.success) return { unreadable: [`Deno could not read it: ${new TextDecoder().decode(r.stderr).trim().split("\n")[0]}`] };
  const doc = JSON.parse(new TextDecoder().decode(r.stdout)) as { nodes: Record<string, { symbols?: { name: string; declarations: { kind: string; def: { tsType?: DocType; properties?: { name: string; tsType?: DocType }[] } }[] }[] }> };
  const node = Object.entries(doc.nodes).find(([u]) => decodeURIComponent(new URL(u).pathname) === file)?.[1];
  const out: ReadDeclaration = { unreadable: [] };
  // The services of a type: its properties, through Declared<…>, Record<never, never> (none) and A & B.
  const services = (t: DocType | undefined, what: string): { name: string; tsType?: DocType }[] | undefined => {
    if (!t) return undefined;
    if (t.kind === "typeLiteral") return t.value.properties;
    if (t.kind === "intersection") {
      const parts = (t.value as DocType[]).map((x) => services(x, what));
      return parts.every(Boolean) ? parts.flat() as { name: string; tsType?: DocType }[] : undefined;
    }
    if (t.kind === "typeRef" && t.value.typeName === "Record" && t.value.typeParams?.every((p: DocType) => p.kind === "keyword" && p.value === "never")) return [];
    if (t.kind === "typeRef" && (t.value.typeName === "Declared" || t.value.typeName === "DeclaredOnPage") && t.value.typeParams?.length === 1) return services(t.value.typeParams[0], what);
    out.unreadable.push(`${what} is written as ${t.repr || t.kind}, which the build cannot read (write the services out, as { "what it does": … })`);
    return undefined;
  };
  const num = (t: DocType | undefined) => t?.kind === "literal" && t.value.kind === "number" ? t.value.number as number : undefined;
  const seen = new Set<string>();
  for (const s of node?.symbols ?? []) {
    const d = s.declarations[0];
    if (d && /Title$/.test(s.name)) {
      const t = d.def.tsType;
      const v = t?.kind === "literal" ? t.value : undefined;
      if (out.title !== undefined) out.unreadable.push("it has more than one …Title");
      else if (v?.kind === "string" && typeof v.string === "string" && v.string.trim()) out.title = v.string;
      else out.unreadable.push(`${s.name} is not a name in quotes (export type ${s.name} = "Its name")`);
      continue;
    }
    if (d && /AsksIfRunning$/.test(s.name)) {
      const t = d.def.tsType;
      const parts: (DocType | undefined)[] = t?.kind === "union" ? t.value : [t];
      const names = parts.map((x) => x?.kind === "literal" && x.value.kind === "string" && typeof x.value.string === "string" ? x.value.string as string : undefined);
      if (out.optional !== undefined) out.unreadable.push("it has more than one …AsksIfRunning");
      else if (names.some((n) => n === undefined)) out.unreadable.push(`${s.name} is not a name in quotes, or names in quotes joined by | (export type ${s.name} = "what it does")`);
      else out.optional = new Set(names as string[]);
      continue;
    }
    const kind = /Offers$/.test(s.name) ? "offers" : /Asks$/.test(s.name) ? "asks" : undefined;
    if (!kind || !d) continue;
    if (seen.has(kind)) { out.unreadable.push(`it has more than one …${kind === "offers" ? "Offers" : "Asks"}`); continue; }
    seen.add(kind);
    // An interface that extends another: its inherited services are not read here (critic 2026-11-16, sixth round, finding 8).
    const inherits = d.kind === "interface" ? (d.def as { extends?: { repr?: string }[] }).extends ?? [] : [];
    if (inherits.length) { out.unreadable.push(`${s.name} extends ${inherits.map((x) => x.repr).join(", ")}, which the build cannot read (write the services out, as { "what it does": … })`); continue; }
    const list = d.kind === "interface" ? d.def.properties : services(d.def.tsType, s.name);
    if (!list) continue;
    const m = new Map<string, number>();
    for (const p of list) {
      const v = kind === "asks" ? num(p.tsType) : num(p.tsType?.kind === "typeLiteral" ? p.tsType.value.properties.find((x: { name: string }) => x.name === "version")?.tsType : undefined);
      if (v === undefined) out.unreadable.push(`${s.name}'s “${p.name}” has no version the build can read (${kind === "asks" ? `"${p.name}": N` : `"${p.name}": { version: N; … }`})`);
      else if (m.has(p.name)) out.unreadable.push(`${s.name} names “${p.name}” twice`);
      else m.set(p.name, v);
    }
    out[kind] = m;
    if (kind === "offers") out.offersName = s.name;
  }
  return out;
}

/** Which of `names` each file names as a string in its code (comments left out), by Deno's own parser (`deno lint` with a
 *  rule of ours, made in a folder of its own). `files`: paths; the answer maps each path to the names it holds. */
export async function serviceNamesIn(files: string[], names: string[]): Promise<Map<string, Set<string>>> {
  const out = new Map<string, Set<string>>(files.map((f) => [f, new Set()]));
  if (!files.length || !names.length) return out;
  const dir = await Deno.makeTempDir({ prefix: "albula names " });
  try {
    await Deno.writeTextFile(`${dir}/rule.ts`, `const NAMES = new Set(${JSON.stringify(names)});
export default { name: "albula", rules: { "service-name": { create(context) { return {
  Literal(node) { if (typeof node.value === "string" && NAMES.has(node.value)) context.report({ node, message: node.value }); },
  TemplateLiteral(node) { if (node.expressions.length === 0 && NAMES.has(node.quasis[0].cooked)) context.report({ node, message: node.quasis[0].cooked }); },
} } } } };
`);
    await Deno.writeTextFile(`${dir}/deno.json`, JSON.stringify({ lint: { plugins: ["./rule.ts"], rules: { tags: [], include: ["albula/service-name"] } } }));
    // Each file read from a copy whose lint directives are turned off (same length, so nothing moves): a file's
    // "deno-lint-ignore-file" would otherwise hide its names from the rule (critic 2026-11-16, sixth round, finding 8).
    const copies = new Map<string, string>();
    await Deno.mkdir(`${dir}/files`);
    for (const [i, f] of files.entries()) {
      const copy = `${dir}/files/${i}.${f.endsWith(".tsx") ? "tsx" : "ts"}`;
      await Deno.writeTextFile(copy, (await Deno.readTextFile(f)).replaceAll("deno-lint-ignore", "deno-lint-ignorX"));
      copies.set(copy, f);
    }
    const r = await new Deno.Command(Deno.execPath(), { args: ["lint", "--json", "--config", `${dir}/deno.json`, ...copies.keys()], stdout: "piped", stderr: "piped" }).output();
    const text = new TextDecoder().decode(r.stdout);
    let found: { diagnostics: { filename: string; message: string }[]; errors: { file_path?: string; message: string }[] };
    try {
      found = JSON.parse(text);
    } catch {
      throw new Error(`deno lint gave no answer the build can read: ${new TextDecoder().decode(r.stderr).trim().split("\n")[0]}`);
    }
    if (found.errors?.length) throw new Error(`deno lint could not read ${found.errors.map((e) => copies.get(e.file_path ?? "") ?? e.file_path ?? e.message).join(", ")}`);
    for (const d of found.diagnostics) out.get(copies.get(decodeURIComponent(new URL(d.filename).pathname)) ?? "")?.add(d.message);
  } finally {
    await Deno.remove(dir, { recursive: true });
  }
  return out;
}

/** The modules whose offers the app's list gathers: each `…Offers` that catalog.ts's `Catalog` is made of (one, or A & B),
 *  by the module folder it is imported from. Read with Deno's own reader. */
export async function gatheredOffers(catalog: string, half: "server" | "page" = "server"): Promise<{ module: string; name: string }[]> {
  const r = await new Deno.Command(Deno.execPath(), { args: ["doc", "--json", "--no-lock", catalog], stdout: "piped", stderr: "piped" }).output();
  if (!r.success) return [];
  const doc = JSON.parse(new TextDecoder().decode(r.stdout)) as { nodes: Record<string, { symbols?: { name: string; declarations: { def: { tsType?: DocType } }[] }[] }> };
  const node = Object.entries(doc.nodes).find(([u]) => decodeURIComponent(new URL(u).pathname) === catalog)?.[1];
  const t = node?.symbols?.find((s) => s.name === (half === "server" ? "Catalog" : "PageCatalog"))?.declarations[0]?.def.tsType;
  const refs = !t ? [] : t.kind === "intersection" ? t.value as DocType[] : [t];
  return refs.flatMap((x) => {
    const m = x.kind === "typeRef" && x.value.resolution?.kind === "import" ? (half === "server" ? /^\.\/([^/]+)\/server\/declaration\.ts$/ : /^\.\.\/([^/]+)\/page\/declaration\.ts$/).exec(x.value.resolution.specifier) : null;
    return m ? [{ module: m[1], name: x.value.resolution.name as string }] : [];
  });
}

/** Each mismatch found, as a sentence; none: []. `modules`: each module with a server half: its name, its declaration as
 *  read (undefined: none), the services' names its code names (server/ and shared/, tests and the declaration left out)
 *  and whether the server runs its server/offers.ts. `gathered`: what catalog.ts gathers (gatheredOffers). */
export function declarationProblems(modules: { module: string; declaration?: ReadDeclaration; named: Set<string>; posted: boolean }[], gathered: { module: string; name: string }[], half: "server" | "page" = "server"): string[] {
  // THE PAGE HALVES THE SAME WAY (Ron, 2026-11-17 morning, "The page halves also reach other modules only through the
  // core": "A"): their declarations (page/declaration.ts), the page's list (page/catalog.ts), what page/main.ts posts.
  const words = half === "server"
    ? { declaration: "server/declaration.ts", list: "the app's list (catalog.ts, its Catalog)", runner: "the server (server.ts) never runs its server/offers.ts", own: "declaration" }
    : { declaration: "page/declaration.ts", list: "the page's list (page/catalog.ts, its PageCatalog)", runner: "the page (page/main.ts) never runs its page/offers.ts", own: "page declaration" };
  const problems: string[] = [];
  const offers = new Map<string, { module: string; version: number }>();
  // What the I/O module offers on this half: asks of it are not a level deeper (the exception, below).
  const ioNames = new Set(modules.find((x) => x.module === IO_MODULE)?.declaration?.offers?.keys() ?? []);
  const ioOffers = (name: string) => ioNames.has(name);
  for (const m of modules) {
    const d = m.declaration;
    if (!d) {
      if (m.named.size) problems.push(`The ${m.module} module names services (${[...m.named].map((n) => `“${n}”`).join(", ")}) but has no ${words.own} (${m.module}/${words.declaration}).`);
      continue;
    }
    for (const u of d.unreadable) problems.push(`The ${m.module} module's ${words.own} cannot be read: ${u}.`);
    if (!d.offers || !d.asks) {
      if (!d.unreadable.length) problems.push(`The ${m.module} module's ${words.own} says ${!d.offers ? "nothing of what it offers (an export named …Offers)" : "nothing of what it asks for (an export named …Asks)"}.`);
      continue;
    }
    for (const [name, version] of d.offers) {
      const other = offers.get(name);
      if (other) problems.push(`Two modules offer the service “${name}”: ${other.module} and ${m.module}.`);
      else offers.set(name, { module: m.module, version });
    }
    if (d.offers.size && !gathered.some((g) => g.module === m.module && g.name === d.offersName)) {
      problems.push(`The ${m.module} module offers services (${d.offersName}) that ${words.list} does not gather, so no module can ask for them.`);
    }
    if (d.offers.size && !m.posted) problems.push(`The ${m.module} module offers services, but ${words.runner}, so they are never posted.`);
    // THE ONE EXCEPTION (Ron, 2026-11-22, 15:17, "Yes D"; DECISIONS.md "An I/O module"): any module may ask the I/O module
    // (`io`), a module that offers services included; the I/O module asks nobody.
    const deep = [...d.asks.keys()].filter((n) => !ioOffers(n));
    if (m.module === IO_MODULE && d.asks.size) problems.push(`The ${IO_MODULE} module (the I/O module) asks for services (${[...d.asks.keys()].map((n) => `“${n}”`).join(", ")}): any module may ask it, so it asks nobody (Ron, 2026-11-22).`);
    else if (d.offers.size && deep.length) {
      problems.push(`The ${m.module} module offers services and also asks for some (${deep.map((n) => `“${n}”`).join(", ")}): a module may ask another one level deep and no further, so a module that offers services asks for none but the I/O module's (Ron, 2026-11-11 and 11-16; 2026-11-22 for the I/O module).`);
    }
  }
  for (const m of modules) {
    const d = m.declaration;
    if (!d?.asks || !d.offers) continue;
    for (const [name, version] of d.asks) {
      const o = offers.get(name);
      if (!o) problems.push(`The ${m.module} module declares that it asks for “${name}”, which no module offers.`);
      else if (o.module === m.module) problems.push(`The ${m.module} module declares that it asks for “${name}”, which it offers itself: its own work is not an ask.`);
      else if (o.version !== version) problems.push(`The ${m.module} module asks for “${name}” at version ${version}; ${o.module} offers version ${o.version}.`);
      if (!m.named.has(name)) problems.push(`The ${m.module} module declares that it asks for “${name}”, but its code never names it.`);
    }
    for (const name of d.optional ?? []) {
      if (!d.asks.has(name)) problems.push(`The ${m.module} module's ${words.own} says it can do without “${name}” (…AsksIfRunning), which its …Asks does not list.`);
    }
    for (const name of m.named) {
      if (!d.asks.has(name) && !d.offers.has(name)) problems.push(`The ${m.module} module's code names the service “${name}”, which its declaration neither asks for nor offers.`);
    }
  }
  return problems;
}

/** THE LIST OF MODULES THE SERVER AND THE PAGE READ AT START (core/server/modules.ts ModulesFile; Ron, 2026-11-10: "every
 *  module ships a short declaration that Albula reads before running any of its code"; 2026-11-16 evening, "A": read by
 *  Albula at start once switching modules on and off is built), made from each module's declarations: its name for people
 *  (one …Title, in either half's declaration), its halves, what it offers and asks for at which version, and the modules
 *  it needs (those that offer a service it asks for, in either half, less those it can do without: …AsksIfRunning, Ron,
 *  2026-11-21, "B"). With the problems, as sentences. */
export function modulesList(modules: { module: string; halves: ("server" | "page")[]; server?: ReadDeclaration; page?: ReadDeclaration }[]): {
  problems: string[];
  file: { version: 1; modules: { id: string; title: string; halves: ("server" | "page")[]; offers: { server?: Record<string, number>; page?: Record<string, number> }; asks: { server?: Record<string, number>; page?: Record<string, number> }; needs: string[]; alwaysOn?: boolean }[] };
} {
  const problems: string[] = [];
  // By half: a page half's ask is answered by a page half's offer, a server half's by a server half's.
  const offeredBy = new Map<string, string>();
  const ioServer = new Set(modules.find((x) => x.module === IO_MODULE)?.server?.offers?.keys() ?? []);
  for (const m of modules) for (const [h, d] of [["server", m.server], ["page", m.page]] as const) for (const n of d?.offers?.keys() ?? []) offeredBy.set(`${h}:${n}`, m.module);
  const list = modules.map((m) => {
    // ONE LEVEL DEEP, BY MODULE, ACROSS ITS HALVES (critic 2026-11-17, qa/2026-11-17-module-checklist.md finding 1: checked
    // half by half, a module offering on its page and asking on its server built, a chain of two). The same half's case is
    // said by declarationProblems.
    // Asks of the I/O module do not count (the exception: any module may ask it; Ron, 2026-11-22).
    const deeper = (asks?: Map<string, number>) => [...(asks?.keys() ?? [])].some((n) => !ioServer.has(n));
    const offersS = !!m.server?.offers?.size, offersP = !!m.page?.offers?.size, asksS = deeper(m.server?.asks), asksP = !!m.page?.asks?.size;
    if ((offersS && asksP) || (offersP && asksS)) {
      problems.push(`The ${m.module} module offers services on its ${offersS ? "server" : "page"} half and asks for some on its ${asksS ? "server" : "page"} half: a module may ask another one level deep and no further, so a module that offers services asks for none, on either half (Ron, 2026-11-11 and 11-16).`);
    }
    const titles = [m.server?.title, m.page?.title].filter((t): t is string => t !== undefined);
    if (!titles.length) problems.push(`The ${m.module} module's declaration gives no name for people (export type …Title = "Its name", in ${m.halves.includes("page") ? `${m.module}/page/declaration.ts` : `${m.module}/server/declaration.ts`}).`);
    if (titles.length > 1) problems.push(`The ${m.module} module's name for people is given in both its declarations; give it in one.`);
    const obj = (x?: Map<string, number>) => x ? Object.fromEntries([...x].sort(([a], [b]) => a < b ? -1 : 1)) : undefined;
    // An ask it can do without (…AsksIfRunning; Ron, 2026-11-21, "B") makes no need.
    const needed = (d?: ReadDeclaration) => [...d?.asks?.keys() ?? []].filter((n) => !d?.optional?.has(n));
    const asked = [...needed(m.server).map((n) => `server:${n}`), ...needed(m.page).map((n) => `page:${n}`)];
    const needs = [...new Set(asked.map((n) => offeredBy.get(n)).filter((x): x is string => !!x && x !== m.module))].sort();
    return {
      id: m.module, title: titles[0] ?? m.module, halves: [...m.halves].sort(),
      offers: { ...(m.server?.offers ? { server: obj(m.server.offers) } : {}), ...(m.page?.offers ? { page: obj(m.page.offers) } : {}) },
      asks: { ...(m.server?.asks ? { server: obj(m.server.asks) } : {}), ...(m.page?.asks ? { page: obj(m.page.asks) } : {}) },
      needs,
      // The I/O module: always on, no switch (Ron, 2026-11-22, 19:32): any module may need it.
      ...(m.module === IO_MODULE ? { alwaysOn: true } : {}),
    };
  });
  return { problems, file: { version: 1, modules: list } };
}

/** THE DECLARATIONS AND THE CATALOGS HOLD TYPES ONLY (critic 2026-11-17, qa/2026-11-17-module-switching.md finding 4: a
 *  module's code re-exported through its declaration and the catalog reached another module unchecked, on both sides):
 *  each file given imports no code (`codeUses`: moduleUses with codeOnly) and declares nothing that runs (read with
 *  Deno's own reader). Each problem as a sentence. */
export async function typesOnlyProblems(src: string, rels: string[]): Promise<string[]> {
  const problems: string[] = [];
  const uses = await moduleUses(src, rels.map((r) => `${src}/${r}`), { codeOnly: true });
  for (const { rel, uses: u } of uses) {
    const code = u.filter((x) => x !== null);
    if (code.length) problems.push(`${rel} brings in code (${code.map((x) => typeof x === "string" ? x : JSON.stringify(x)).join(", ")}): it holds types only, so another module reaches nothing through it but types.`);
  }
  for (const rel of rels) {
    const r = await new Deno.Command(Deno.execPath(), { args: ["doc", "--json", "--no-lock", `${src}/${rel}`], stdout: "piped", stderr: "piped" }).output();
    if (!r.success) { problems.push(`${rel} could not be read by Deno's reader.`); continue; }
    const doc = JSON.parse(new TextDecoder().decode(r.stdout)) as { nodes: Record<string, { symbols?: { name: string; declarations: { kind: string }[] }[] }> };
    const node = Object.entries(doc.nodes).find(([u]) => decodeURIComponent(new URL(u).pathname) === `${src}/${rel}`)?.[1];
    for (const sym of node?.symbols ?? []) {
      const kinds = sym.declarations.map((d) => d.kind).filter((k) => k !== "typeAlias" && k !== "interface" && k !== "import");
      if (kinds.length) problems.push(`${rel} holds ${sym.name}, which is code (${kinds.join(", ")}): it holds types only.`);
    }
  }
  return problems;
}

/** A PAGE HALF ASKS ANOTHER MODULE'S SERVER NOTHING DIRECTLY (critic 2026-11-17, finding 4: a page half could call another
 *  module's addresses with fetch, which no import shows). `claims`: each module's addresses, as its server/addresses.ts
 *  claims them; `files`: each module's page and shared code (tests left out), with its text. An address a module's code
 *  names (a quoted "api/…" or "copies") claimed by another module is a problem; the core's are any module's to use. */
export function addressProblems(claims: { module: string; address: string }[], files: { rel: string; text: string }[]): string[] {
  const problems: string[] = [];
  for (const { rel, text } of files) {
    const top = rel.split("/")[0];
    const code = text.split("\n").map((l) => l.replace(/\/\/.*$/, "")).filter((l) => !/^\s*\*/.test(l)).join("\n");
    // Any way of writing it (critic 2026-11-17, qa/2026-11-17-module-checklist.md finding 2: "./api/databases" passed):
    // inside a quoted text, after a quote, "./" or "/", the address's first parts, however deep it goes on; and "api/"
    // followed by nothing written (a name put in while running) is refused, as no check could say what it reaches.
    for (const m of code.matchAll(/(?:["'`]|["'`]\.\/|\/)(api\/[A-Za-z0-9_-]+|copies|_log)(?=[\/"'`?$#]|$)/gm)) {
      const owner = claims.find((c) => c.address === m[1])?.module;
      const s = `${rel} names the address ${m[1]}, which the ${owner} module answers: a module's page reaches another module only through the page's catalog of services.`;
      if (owner && owner !== top && !problems.includes(s)) problems.push(s);
    }
    for (const _ of code.matchAll(/["'`](?:\.\/|\/)?api\/["'`]?\s*(?:\+|\$\{)/g)) {
      const s = `${rel} makes an address while running ("api/" and a name put in): write the address out, so the build can say which module answers it.`;
      if (!problems.includes(s)) problems.push(s);
    }
  }
  return problems;
}

/** Each module's addresses, as its server/addresses.ts claims them (`table.claim("who", "address", …)`). */
export function claimedAddresses(module: string, text: string): { module: string; address: string }[] {
  return [...text.matchAll(/\.claim\(\s*"[^"]*"\s*,\s*"([^"]+)"/g)].map((m) => ({ module, address: m[1] }));
}

/** EVERY SETTINGS PART CHECKED (critic 2026-11-17, qa/2026-11-17-module-checklist.md finding 3: a part's version check is one
 *  line its module must remember, and with it deleted a changed part built): each module with a server/settings.ts
 *  keeps, in its kept versions (server/service-versions.ts or server/versions.ts), a type ending in SettingsChecked made
 *  with NoProblems<VersionProblems<…>>; the core's own part the same, in core/server/settings.ts. Each missing one as a
 *  sentence. `texts`: each file's text by its path inside albula/. */
export function settingsCheckProblems(texts: Map<string, string>): string[] {
  const problems: string[] = [];
  const checked = (t?: string) => !!t && /export\s+type\s+\w*SettingsChecked\s*=\s*NoProblems<\s*VersionProblems</.test(t);
  for (const rel of texts.keys()) {
    const m = /^([^/]+)\/server\/settings\.ts$/.exec(rel);
    if (!m) continue;
    const top = m[1];
    const kept = top === "core" ? [rel] : [`${top}/server/service-versions.ts`, `${top}/server/versions.ts`];
    if (!kept.some((k) => checked(texts.get(k)))) {
      problems.push(`The ${top} module's part of the settings file has no version check: ${top === "core" ? rel : `its kept versions (${top}/server/service-versions.ts or versions.ts)`} must hold "export type …SettingsChecked = NoProblems<VersionProblems<…>>", so a change to the part without a raised version stops the build.`);
    }
  }
  return problems;
}

/** THE DOCK APP'S SOURCES, fingerprinted (tools/make-app.ts writes it into the app; build.test.ts compares it with the code
 *  as it stands, so a change to the window or the launcher that the app does not carry yet is said; critic 2026-11-22,
 *  qa/2026-11-22-dock-app.md, finding 5): sha256 over tools/app.ts, tools/build-lib.ts and tools/window/*.ts, by name. */
export async function dockAppSourcesHash(tools: string): Promise<string> {
  const names = ["app.ts", "build-lib.ts", ...[...Deno.readDirSync(`${tools}/window`)].filter((e) => e.isFile && e.name.endsWith(".ts")).map((e) => `window/${e.name}`)].sort();
  const parts: string[] = [];
  for (const n of names) parts.push(`${n}\n${await Deno.readTextFile(`${tools}/${n}`)}`);
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(parts.join("\n\u0000\n")));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** How many databases in `folder` hold working copies of another converter than the code in `src` makes (each one's record
 *  file read only), or segmentations' working copies of another reader (labelCopiesOfAnotherReader, below; 2026-12-13), or
 *  any copy an opening or Albula's start would make or make again by the code's own rules (copiesToMake, below; the
 *  critic of 2026-12-13, morning fixes, finding 5). Such databases must not be handed to tests or development tools: an
 *  opening there remakes a copy, a write into the databases (2026-12-10: ONE-COPY-STAGE-1.md section 7). */
export async function databasesOfAnotherConverter(src: string, folder: string): Promise<number> {
  const converter = (await import(fileUrl(`${src}/database/server/copies.ts`)) as { CONVERTER: number }).CONVERTER;
  let other = 0;
  for (const e of await Array.fromAsync(Deno.readDir(folder)).catch(() => [] as Deno.DirEntry[])) {
    if (!e.isDirectory || e.name.startsWith(".")) continue;
    const rec = `${folder}/${e.name}/albula.sqlite`;
    if (!(await Deno.stat(rec).then(() => true, () => false))) continue;
    // Read as the databases are always read from outside Albula: SQLite's own program, read only and unchanging (Deno's
    // read-only open refuses these files). A record it cannot read counts as another converter's: clones, to be safe.
    const uri = `file:${rec.split("/").map(encodeURIComponent).join("/")}?mode=ro&immutable=1`;
    const q = `SELECT (SELECT COUNT(*) FROM copies WHERE converter <> ${converter}) + (SELECT COUNT(*) FROM not_copied WHERE converter <> ${converter});`;
    const r = await new Deno.Command("/usr/bin/sqlite3", { args: [uri, q], stdout: "piped", stderr: "null" }).output().catch(() => undefined);
    const n = r?.success ? Number(new TextDecoder().decode(r.stdout).trim()) : NaN;
    if (!(n === 0) || await labelCopiesOfAnotherReader(src, `${folder}/${e.name}`) || await copiesToMake(src, `${folder}/${e.name}`)) other++;
  }
  return other;
}

/** HOW MANY WORKING COPIES OF A DATABASE AN OPENING OR ALBULA'S START WOULD MAKE, OR MAKE AGAIN, by the code's own rules
 *  (the critic of 2026-12-13, morning fixes, finding 5: the guard compared the reader's number only; a copy stale for its
 *  files, on another volume, of another form, or a segmentation with none would be written by a test that opened it, and
 *  an opening that wanted one wrote a probe file into the real labels folder). The scans': copyState for every copy the
 *  record lists. The segmentations': labelCopyState (form, reader, file, the volume it lies on) for every segmentation, a
 *  tie noted on it left out (label-copies.ts notedTie: no copy is made and nothing written for it).
 *  Read only: the record file copied first by SQLite's own program, read only, into a folder of the run's, and that copy
 *  opened; the copies' files are read where they are. One that cannot be judged counts, to be safe. */
export async function copiesToMake(src: string, database: string): Promise<number> {
  const { copyState } = await import(fileUrl(`${src}/database/server/copies.ts`)) as { copyState(db: unknown, folder: string, series: string): Promise<{ valid: boolean }> };
  const { labelCopyState } = await import(fileUrl(`${src}/database/server/label-copy.ts`)) as { labelCopyState(folder: string, series: string, files: string[], o: { reader: string }): Promise<{ valid: boolean }> };
  const reader = (await import(fileUrl(`${src}/io/server/read-dicom-seg.ts`)) as { DICOM_SEG_READER: string }).DICOM_SEG_READER;
  // A segmentation noted as tied (its file names images that several volumes of its scan hold alike) gets no copy and its
  // note holds: nothing is written for it, so it does not count (the critic of the afternoon fixes, 2026-12-13, finding 5).
  const { notedTie } = await import(fileUrl(`${src}/database/server/label-copies.ts`)) as { notedTie(root: string, series: string, files: string[], reader: string): Promise<string | undefined> };
  const { DatabaseSync } = await import("node:sqlite");
  const root = Deno.realPathSync(database);
  const tmp = await Deno.makeTempDir({ prefix: "albula guard " });
  try {
    const rec = `${root}/albula.sqlite`;
    const copied = `${tmp}/albula.sqlite`;
    const r = await new Deno.Command("/usr/bin/sqlite3", { args: [`file:${rec.split("/").map(encodeURIComponent).join("/")}?mode=ro`, `.backup '${copied.replaceAll("'", "''")}'`], stdout: "null", stderr: "null" }).output().catch(() => undefined);
    if (!r?.success) return 1;
    const db = new DatabaseSync(copied, { readOnly: true });
    try {
      let n = 0;
      for (const { series } of db.prepare("SELECT series FROM copies").all() as { series: string }[]) {
        if (!(await copyState(db, root, series).catch(() => ({ valid: false }))).valid) n++;
      }
      const segs = new Map<string, string[]>();
      for (const x of db.prepare("SELECT i.series AS series, i.file AS file FROM images i JOIN series s ON s.uid = i.series WHERE s.modality = 'SEG' AND i.file IS NOT NULL ORDER BY i.series, i.file").all() as { series: string; file: string }[]) segs.set(x.series, [...(segs.get(x.series) ?? []), x.file]);
      for (const [series, files] of segs) {
        if ((await labelCopyState(root, series, files, { reader }).catch(() => ({ valid: false }))).valid) continue;
        if (!(await notedTie(root, series, files, reader).catch(() => undefined))) n++;
      }
      return n;
    } finally {
      db.close();
    }
  } finally {
    await Deno.remove(tmp, { recursive: true }).catch(() => {});
  }
}

/** HOW MANY OF A DATABASE'S SEGMENTATIONS' WORKING COPIES WERE MADE BY ANOTHER READER than the code in `src` reads with
 *  (each copy's description, `SlicerAlbula-Labels/<series>.zarr/zarr.json`, read only; one that cannot be read counts).
 *  An opening of such a segmentation, or Albula's start, makes its copy again: a write into the database (the critic of
 *  2026-12-13, comma and SEG reader, finding 2: the reader's number moved, and every copy of the one before is stale). So
 *  databasesOfAnotherConverter counts such a database too, and the tests are given clones of it. */
export async function labelCopiesOfAnotherReader(src: string, database: string): Promise<number> {
  const reader = (await import(fileUrl(`${src}/io/server/read-dicom-seg.ts`)) as { DICOM_SEG_READER: string }).DICOM_SEG_READER;
  let other = 0;
  for (const e of await Array.fromAsync(Deno.readDir(`${database}/SlicerAlbula-Labels`)).catch(() => [] as Deno.DirEntry[])) {
    if (!e.isDirectory || !e.name.endsWith(".zarr")) continue;
    const r = await Deno.readTextFile(`${database}/SlicerAlbula-Labels/${e.name}/zarr.json`).then((t) => (JSON.parse(t) as { attributes?: { albula?: { reader?: unknown } } }).attributes?.albula?.reader, () => undefined);
    if (r !== reader) other++;
  }
  return other;
}
