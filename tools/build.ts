// Builds version 2 of Albula, and only version 2: the folder `albula/` of SlicerLive, nothing else.
//
//   deno run -A tools/build.ts          type checks, then bundles into run/build/
//   deno run -A tools/build.ts --serve [--port N] [--no-sandbox] [--browser | --no-browser]   builds, then serves on this
//                                                 Mac, in the Mac's sandbox, and opens it in a window of its own (a new key each
//                                                 start; --browser: in the default browser; --window-for <pid>: the
//                                                 Dock app, tools/app.ts, opens the window and ends the start with SIGTERM;
//                                                 --no-haversack: haversack is not started with Albula, for the tests)
//   deno run -A tools/build.ts --test   runs the tests: albula/'s and this folder's (build.test.ts)
//   deno run -A tools/build.ts --commit-check --repo <dir>   the structure checks and the type check only, a test file's
//                                                 problems refused (the SlicerLive commit hook, slicerlive-pre-commit.sh)
//   deno run -A tools/build.ts --test-release   the memory tests on the largest volume (minutes), in Deno and in WebKit
//
// Options (for the tests; the defaults are all a person needs):
//   --repo <dir>  the SlicerLive checkout: its deno.jsonc (every package's version, one place) and DENO_VERSION
//                 (default: code/SlicerLive in version 2's folder, beside these tools)
//   --src <dir>   the folder to build (default: <repo>/albula)
//   --out <dir>   where the page goes (default: run/build in version 2's folder, outside git)
//
// What it never does: build, sign, replace or touch an installed app. It writes only into --out (and, for a build of the
// default source, its record of the structure checks, run/structure-checks.json; below), after resolving every
// link in it, and refuses /Applications, anything inside an .app, the frozen app's settings folder, the databases' folders
// and the source (build-lib.ts, whyRefused). It deletes an existing --out only if it is an earlier build (it holds
// build-stamp.txt). It changes nothing in the repository: every Deno run is --frozen, so even the lock file stays.
// Around every build and every test run it compares the frozen app's settings folder (names, sizes, times) and checks the
// frozen app's signature, before and after; a change it did not expect stops it.
//
// THE TYPE CHECK FIRST (Ron, 2026-11-10: "yes, type check for every build"), in three parts, because page code and Deno
// code run in different places: code that runs in the page (albula/page/, core/, steve/, each module's page/ and shared/) with the browser's and
// WebGPU's types and WITHOUT Deno's (albula/browser.deno.json); the tests of that code with Deno's added
// (browser-tests.deno.json); everything else with Deno's types and without the browser's. If any part fails, the build
// stops before anything is written.
// THE TESTS (--test): the ordinary ones side by side in ten processes (the Deno side in four, the build's own tests in
// five, the page code in one; their headings in the order they finish) and beside them the memory test in Deno
// (*.solo.ts, a process of its own with --v8-flags=--expose-gc); then the WebKit checks, each alone. --test-release runs
// only the memory tests of the largest volume, which take minutes, with nothing beside them.
// THE BUILD STAMP (as version 1's rebuild, for the same reason: a window keeps the program it loaded): the date and time,
// SlicerLive's commit ("+" when anything in that checkout is not committed), and this tools folder's commit (same "+").
// Compiled into the page's program, and put on the script's address so a cached older program is not served.

import { assemblerProblems, databasesOfAnotherConverter, databaseStamp, runFolder, stampChanges, addressProblems, claimedAddresses, declarationProblems, settingsCheckProblems, defaults, modulesList, NOT_MODULES, typesOnlyProblems, frozenRunning, frozenSnapshot, gatheredOffers, halvesProblems, moduleUses, readDeclaration, realOrPlanned, serviceNamesIn, whyRefused, fileUrl } from "./build-lib.ts";

function arg(name: string): string | undefined {
  const i = Deno.args.indexOf(name);
  if (i < 0) return undefined;
  const v = Deno.args[i + 1];
  if (!v || v.startsWith("--")) fail(`${name} needs a folder after it.`);
  return v;
}

function fail(message: string): never {
  console.error(`${Deno.args.includes("--test") ? "TESTS NOT PASSED" : Deno.args.includes("--commit-check") ? "NOT COMMITTED" : "NOT BUILT"}: ${message}`);
  Deno.exit(1);
}

const strip = (p: string) => p.replace(/\/+$/, "");
const d = await defaults(import.meta.url);
const repo = strip(arg("--repo") ?? d.repo);
const src = strip(arg("--src") ?? `${repo}/albula`);
const out = strip(arg("--out") ?? d.out);
const testMode = Deno.args.includes("--test");
const testLargest = Deno.args.includes("--test-release");
// --commit-check (the SlicerLive commit hook, tools/slicerlive-pre-commit.sh): the structure checks and the type check of
// the tree given by --repo, a test file's problems refused as on a test run; nothing bundled, nothing written.
const commitCheck = Deno.args.includes("--commit-check");
const config = `${repo}/deno.jsonc`;
const pageDir = `${src}/page`;
const browserConfig = `${src}/browser.deno.json`;
const browserTestsConfig = `${src}/browser-tests.deno.json`;
const deno = Deno.execPath();
const home = Deno.env.get("HOME");
if (!home) fail("HOME is not set.");

async function run(cmd: string, args: string[], opts: { cwd?: string; env?: Record<string, string>; timeoutMs?: number } = {}) {
  const ac = new AbortController();
  const timer = opts.timeoutMs ? setTimeout(() => ac.abort(), opts.timeoutMs) : undefined;
  const r = await new Deno.Command(cmd, { args, cwd: opts.cwd ?? repo, env: opts.env, stdout: "piped", stderr: "piped", signal: ac.signal })
    .output();
  clearTimeout(timer);
  const dec = new TextDecoder();
  return { ok: r.success, code: r.code, stdout: dec.decode(r.stdout), stderr: dec.decode(r.stderr), timedOut: ac.signal.aborted };
}

// Deno's version, pinned in one place (the repository's DENO_VERSION), as version 1's rebuild checks it.
const wanted = (await Deno.readTextFile(`${repo}/DENO_VERSION`)).trim();
if (Deno.version.deno !== wanted) {
  fail(`this build needs Deno ${wanted} (${repo}/DENO_VERSION); this Mac runs ${Deno.version.deno}.`);
}
for (const [what, p] of [["the source", src], ["the page folder", pageDir]]) {
  try {
    if (!(await Deno.stat(p)).isDirectory) fail(`${what}, ${p}, is not a folder.`);
  } catch (e) {
    if (e instanceof Deno.errors.NotFound) fail(`${what}, ${p}, does not exist.`);
    throw e;
  }
}

// The frozen app, before.
const before = await frozenSnapshot(home);
if (before.signature !== "verifies" && before.signature !== "no app") fail(`the frozen app ${before.signature} (before).`);

async function frozenAfter() {
  const after = await frozenSnapshot(home!);
  const was = new Set(before.entries), now = new Set(after.entries);
  const changed = [...new Set([...was, ...now])].filter((e) => !was.has(e) || !now.has(e)).map((e) => e.split("\t")[0]);
  const names = [...new Set(changed)].sort();
  if (after.signature !== before.signature) fail(`the frozen app's signature: before "${before.signature}", after "${after.signature}".`);
  if (names.length === 0) {
    console.log(`Frozen app: settings folder unchanged (${after.entries.length} entries); signature ${after.signature}.`);
  } else if (await frozenRunning()) {
    console.log(`Frozen app: it is running, and its folder changed meanwhile (its own writes): ${names.join(", ")}.`);
  } else {
    fail(`the frozen app's settings folder changed, and the frozen app is not running: ${names.join(", ")}.`);
  }
}

// Which files are which. Code that runs in the page is checked with the browser's types and WebGPU's, without Deno's
// (browser.deno.json): albula/page/, core/ (not core/server/), steve/, and every module's page/ and shared/ (a module's
// shared code as page code, the stricter; with Deno's types too where a server half uses it). Decided by the folder, so a
// new module needs no entry here (critic, qa/2026-11-16-server-core.md, fourth round, finding 2). The tests of page code
// (*.test.ts, *.testing.ts, *.solo.ts there) with Deno's types added (browser-tests.deno.json); everything else, every
// server/ folder included, with Deno's types (the repository's deno.jsonc).
const PAGE_TOPS = new Set(["page", "core", "steve"]);
const isPageCode = (rel: string) => {
  const parts = rel.split("/");
  if (parts.length < 2 || parts.includes("server") || rel.endsWith(".server.ts")) return false;
  return PAGE_TOPS.has(parts[0]) || (parts.length > 2 && (parts[1] === "page" || parts[1] === "shared"));
};
const isTest = (name: string) => /\.(test|testing|solo)\.ts$/.test(name);
const browserFiles: string[] = [], browserTests: string[] = [], denoFiles: string[] = [];
async function collect(dir: string) {
  for await (const e of Deno.readDir(dir)) {
    const p = `${dir}/${e.name}`;
    if (e.isDirectory) { if (e.name !== "node_modules" && !e.name.startsWith(".")) await collect(p); continue; }
    if (!e.isFile || !e.name.endsWith(".ts")) continue;
    const rel = p.slice(src.length + 1);
    const inBrowser = isPageCode(rel);
    (inBrowser ? (isTest(e.name) ? browserTests : browserFiles) : denoFiles).push(p);
  }
}
await collect(src);
for (const l of [browserFiles, browserTests, denoFiles]) l.sort();

// THE STRUCTURE CHECKS BELOW, SKIPPED WHEN NOTHING THEY READ HAS CHANGED (Ron, 2026-11-28: the Dock's Albula "takes much
// longer to start up ... It feels like something is waiting"; measured: 4.1 s of a 6 s start, at every start, the files
// unchanged). They read only the .ts files collected above and the configurations, judged by this file and build-lib.ts
// under this Deno: when all of those are byte for byte what they were at the last build whose checks passed, that build's
// result (no problems, and the list of modules) is used again. Only for the default source (the Dock's start; a build of
// another --src, as the build's own tests make, neither reads nor writes the record), and never on a test run (--test),
// which always runs them. To run them anyway, delete run/structure-checks.json (outside git). The record carries a sum of
// the list it keeps; a record whose list does not match its sum, or holds no module, is not used (the critic of
// 2026-11-28, qa/2026-11-28-three-d-hold-and-build-skip-critic.md, finding 2), and it is written only when the files are
// still what the checks read (finding 8).
const checksRecord = `${d.tools}/../run/structure-checks.json`;
const checksUsed = !testMode && !testLargest && src === `${strip(d.repo)}/albula`;
const sha256 = async (b: Uint8Array) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", b))].map((x) => x.toString(16).padStart(2, "0")).join("");
const checksKeyNow = async () => {
  const enc = new TextEncoder(), parts: Uint8Array[] = [enc.encode(`deno ${Deno.version.deno}\n`)];
  for (const f of [`${d.tools}/build.ts`, `${d.tools}/build-lib.ts`, config, browserConfig, browserTestsConfig, ...browserFiles, ...browserTests, ...denoFiles]) {
    parts.push(enc.encode(`\n${f.startsWith(src) ? f.slice(src.length) : f}\n`), await Deno.readFile(f));
  }
  const all = new Uint8Array(parts.reduce((n, x) => n + x.length, 0));
  let at = 0;
  for (const x of parts) { all.set(x, at); at += x.length; }
  return await sha256(all);
};
const listSum = (key: string, list: unknown) => sha256(new TextEncoder().encode(`${key}\n${JSON.stringify(list)}`));
const checksKey = checksUsed ? await checksKeyNow() : "";
const checksBefore = checksUsed ? await Deno.readTextFile(checksRecord).then((t) => JSON.parse(t) as { key?: string; src?: string; modulesFile?: { modules?: unknown }; sum?: string }, () => undefined) : undefined;
const checksSkipped = !!checksBefore && checksBefore.key === checksKey && checksBefore.src === src &&
  Array.isArray(checksBefore.modulesFile?.modules) && checksBefore.modulesFile.modules.length > 0 &&
  checksBefore.sum === await listSum(checksKey, checksBefore.modulesFile);

// A TEST FILE NEVER STOPS A BUILD THAT IS NOT A TEST RUN (the nightly critic of 2026-12-15, finding 1: a page test that
// imported a server's file refused the build, and so the Dock app's start, at 23:02; the same had happened with a test's
// type error on 2026-11-28). Tests never ship: a problem that lies only in test files (*.test.ts, *.testing.ts,
// *.solo.ts) is said as a WARNING in the build's output (the Dock app's log, run/albula.log) and the page is built; a test
// run (--test, --test-release) refuses it as before, and so does the commit hook (tools/slicerlive-pre-commit.sh). While
// such a warning stands, the structure checks' record is not written, so every start says it again.
const testWarnings: string[] = [];
const testFileOf = (problem: string) => /^(\S+\.(test|testing|solo)\.ts)\b/.exec(problem)?.[1];
/** The problems that stop this build: all of them on a test run; on any other, those not of a test file (the rest are
 *  said as warnings). */
const stopping = (problems: string[]): string[] => {
  if (testMode || testLargest || commitCheck) return problems;
  const ofTests = problems.filter((p) => testFileOf(p));
  for (const p of ofTests) {
    const w = `WARNING: a test file does not pass the build's checks; the app is built anyway (tests never ship), the suite and a commit refuse it: ${p}`;
    console.error(w);
    testWarnings.push(w);
  }
  return problems.filter((p) => !testFileOf(p));
};

// THE HALVES OF A MODULE (build-lib.ts halvesProblems): checked before the types, on every build and every test run.
if (!checksSkipped) {
  const all = [...browserFiles, ...browserTests, ...denoFiles];
  const uses = await moduleUses(src, all);
  const problems = halvesProblems(uses);
  // THE PAGE'S ASSEMBLER HELD TO TODAY'S IMPORTS AND ASKS, lists that may only get shorter (build-lib.ts assemblerProblems;
  // CORE-DESIGN-PLAN.md, seventh draft, piece A1; the slim-core review, findings 1 and 4).
  const main = uses.find((x) => x.rel === "page/main.ts");
  // Never skipped (critic 2026-12-13, finding 5d: a page/main.ts not among the files read let the whole check pass).
  if (!main) problems.push("page/main.ts was not among the files read, so the page's assembler could not be checked.");
  else problems.push(...assemblerProblems(main.uses, await Deno.readTextFile(`${src}/page/main.ts`)));
  const stop = stopping(problems);
  if (stop.length) fail(`a module's halves cross:\n  ${stop.join("\n  ")}`);
}

/** The list of modules written beside the page (below), made from the declarations here. */
let modulesFile: ReturnType<typeof modulesList>["file"] | undefined = checksSkipped ? checksBefore!.modulesFile as ReturnType<typeof modulesList>["file"] : undefined;

// THE DECLARATIONS (build-lib.ts declarationProblems): what each module offers and asks for, read by Deno's own reader,
// against the services' names its code holds (Deno's own parser), what the others offer, what catalog.ts gathers and
// what server.ts posts; checked before the types too.
if (!checksSkipped) {
  const all = [...browserFiles, ...browserTests, ...denoFiles].map((p) => p.slice(src.length + 1));
  const withServer = [...new Set(all.filter((r) => r.split("/")[1] === "server" && r.split("/")[0] !== "core").map((r) => r.split("/")[0]))].sort();
  const declarations = new Map(await Promise.all(withServer.filter((m) => all.includes(`${m}/server/declaration.ts`))
    .map(async (m) => [m, await readDeclaration(`${src}/${m}/server/declaration.ts`)] as const)));
  const names = [...new Set([...declarations.values()].flatMap((d) => [...d.offers?.keys() ?? [], ...d.asks?.keys() ?? []]))];
  const code = (m: string) => all.filter((r) => (r.startsWith(`${m}/server/`) || r.startsWith(`${m}/shared/`)) && r !== `${m}/server/declaration.ts` && !isTest(r.split("/").pop()!));
  const named = await serviceNamesIn(withServer.flatMap(code).map((r) => `${src}/${r}`), names);
  // What the server runs (as code, not only types): a module's offers are posted by its server/offers.ts.
  const server = all.includes("server.ts") ? await moduleUses(src, [`${src}/server.ts`], { codeOnly: true }) : [];
  const runs = new Set(server.flatMap((s) => s.uses.filter((u): u is string => typeof u === "string")));
  const modules = withServer.map((module) => ({
    module,
    declaration: declarations.get(module),
    named: new Set(code(module).flatMap((r) => [...named.get(`${src}/${r}`) ?? []])),
    posted: runs.has(`${module}/server/offers.ts`),
  }));
  const problems = declarationProblems(modules, all.includes("catalog.ts") ? await gatheredOffers(`${src}/catalog.ts`) : []);
  if (problems.length) fail(`the modules' declarations do not match:\n  ${problems.join("\n  ")}`);
  // THE LIST OF MODULES ALBULA READS AT START (core/server/modules.ts; Ron, 2026-11-16 evening, "A": read at start once
  // switching modules on and off is built): every module, by its folder, with a server half, a page half or both.
  const halvesOf = (m: string) => (["server", "page"] as const).filter((h) => all.some((r) => r.startsWith(`${m}/${h}/`)));
  const everyModule = [...new Set(all.map((r) => r.split("/")).filter((p) => p.length > 2 && !NOT_MODULES.has(p[0]) && (p[1] === "server" || p[1] === "page")).map((p) => p[0]))].sort();
  const pageDeclarations = new Map(await Promise.all(everyModule.filter((m) => all.includes(`${m}/page/declaration.ts`))
    .map(async (m) => [m, await readDeclaration(`${src}/${m}/page/declaration.ts`)] as const)));
  // THE PAGE HALVES, CHECKED AS THE SERVER HALVES ARE (Ron, 2026-11-17 morning, "The page halves also reach other modules
  // only through the core": "A"): each page declaration against the names its page code holds, what the others offer,
  // what page/catalog.ts gathers and what page/main.ts posts.
  {
    const withPage = everyModule.filter((m) => halvesOf(m).includes("page"));
    const pageNames = [...new Set([...pageDeclarations.values()].flatMap((dd) => [...dd.offers?.keys() ?? [], ...dd.asks?.keys() ?? []]))];
    const pageCode = (m: string) => all.filter((r) => (r.startsWith(`${m}/page/`) || r.startsWith(`${m}/shared/`)) && r !== `${m}/page/declaration.ts` && !isTest(r.split("/").pop()!));
    const pageNamed = await serviceNamesIn(withPage.flatMap(pageCode).map((r) => `${src}/${r}`), pageNames);
    const main = all.includes("page/main.ts") ? await moduleUses(src, [`${src}/page/main.ts`], { codeOnly: true }) : [];
    const pageRuns = new Set(main.flatMap((x) => x.uses.filter((u): u is string => typeof u === "string")));
    problems.push(...declarationProblems(withPage.map((module) => ({
      module,
      declaration: pageDeclarations.get(module),
      named: new Set(pageCode(module).flatMap((r) => [...pageNamed.get(`${src}/${r}`) ?? []])),
      posted: pageRuns.has(`${module}/page/offers.ts`),
    })), all.includes("page/catalog.ts") ? await gatheredOffers(`${src}/page/catalog.ts`, "page") : [], "page"));
  }
  const listed = modulesList(everyModule.map((m) => ({ module: m, halves: [...halvesOf(m)], server: declarations.get(m), page: pageDeclarations.get(m) })));
  problems.push(...listed.problems);
  // TYPES ONLY in the declarations, their kept versions and the catalogs; NO OTHER MODULE'S ADDRESS in a page half
  // (critic 2026-11-17, qa/2026-11-17-module-switching.md finding 4).
  const typesOnly = all.filter((r) => r === "catalog.ts" || r === "page/catalog.ts" || /^[^/]+\/(server|page)\/(declaration|service-versions|versions)\.ts$/.test(r));
  problems.push(...await typesOnlyProblems(src, typesOnly));
  const claims = (await Promise.all(everyModule.filter((m) => all.includes(`${m}/server/addresses.ts`))
    .map(async (m) => claimedAddresses(m, await Deno.readTextFile(`${src}/${m}/server/addresses.ts`))))).flat();
  const pageFiles = all.filter((r) => everyModule.includes(r.split("/")[0]) && /^[^/]+\/(page|shared)\//.test(r) && !isTest(r.split("/").pop()!));
  problems.push(...settingsCheckProblems(new Map(await Promise.all(all.filter((r) => /^[^/]+\/server\/(settings|service-versions|versions)\.ts$/.test(r))
    .map(async (r) => [r, await Deno.readTextFile(`${src}/${r}`)] as const)))));
  problems.push(...addressProblems(claims, await Promise.all(pageFiles.map(async (rel) => ({ rel, text: await Deno.readTextFile(`${src}/${rel}`) })))));
  if (problems.length) fail(`the modules' declarations do not match:\n  ${problems.join("\n  ")}`);
  modulesFile = listed.file;
  // Passed: kept for the next start, if the files are still what the checks read (a start that finds the record
  // unreadable, or not matching, runs the checks; a record that cannot be written costs only the next start's time).
  if (checksUsed && !testWarnings.length && await checksKeyNow() === checksKey) {
    await Deno.mkdir(`${d.tools}/../run`, { recursive: true }).catch(() => {});
    await Deno.writeTextFile(checksRecord, JSON.stringify({ key: checksKey, src, modulesFile, sum: await listSum(checksKey, modulesFile) }) + "\n").catch(() => {});
  }
}

if (testMode || testLargest) {
  // Every test must run on this run: a test that left itself out is a failure here. The ordinary tests run side by
  // side (ten processes: the Deno side in four, the build's own tests in five, the page code's in one), and beside them
  // the release check (*.solo.ts); then the WebKit checks, each alone.
  // --test-release runs only the memory tests of the largest volume (*-largest.solo.ts), which take minutes.
  const t0 = performance.now();
  // The version 1 database kept for step 2's tests (data/version1-fixture; its README says what it is),
  // and a local copy of OpenNeuro ds001226 for the BIDS import's test (nothing is downloaded by a test).
  const data = d.data;
  // And an NRRD file (a public ds001226 b0 volume) for the working copy of a volume file (step 3a).
  // IS THE SCREEN LOCKED (2026-11-15 night: Ron's Mac locked itself at 16:39; the WebKit memory test then stalled in three
  // of six runs, the display kept on): the console session's lock flag, as ioreg reports it. A cause suspected, not shown;
  // said when a WebKit test stops, so the record does not blame the display.
  const screenLocked = async () => {
    try {
      const o = await new Deno.Command("/usr/sbin/ioreg", { args: ["-n", "Root", "-d1"], stdout: "piped", stderr: "null" }).output();
      return /"CGSSessionScreenIsLocked"=Yes/.test(new TextDecoder().decode(o.stdout));
    } catch { return false; }
  };
  // The databases folder for the tests that read the real databases (core/testing.testing.ts copyOf): the database
  // module's own setting (Ron, 2026-11-17: each module owns its part of the settings file), read here because the core
  // uses no module.
  const realDatabases = await (await import(fileUrl(`${src}/database/server/settings.ts`)) as { databasesFolder(): Promise<string> }).databasesFolder();
  // CLONES, WHEN THIS CODE'S CONVERTER IS NOT THE ONE THE DATABASES' COPIES WERE MADE WITH (2026-12-10: a suite on the stage 1
  // branch opened a scan whose copy was then "out of date", and the opening remade it in the real database; ONE-COPY-STAGE-1.md
  // section 7): the tests get APFS clones of the databases (made in seconds, sharing the disk's blocks until written), removed
  // when the run ends. Where clones cannot be made (not an APFS disk), the run stops rather than copy the databases whole.
  // The same when a segmentation's working copy was made by another reader than this code's (2026-12-13, the reader moved
  // to 2: an opening, or the start's job, would make it again there; tools/build-lib.ts labelCopiesOfAnotherReader), and
  // whenever any copy, a scan's or a segmentation's, is one an opening or the start would make or make again by the code's
  // own rules (copiesToMake; the critic of 2026-12-13, morning fixes, finding 5).
  const testDatabases = await (async () => {
    const converter = (await import(fileUrl(`${src}/database/server/copies.ts`)) as { CONVERTER: number }).CONVERTER;
    const names = (await Array.fromAsync(Deno.readDir(realDatabases)).catch(() => [] as Deno.DirEntry[])).filter((e) => e.isDirectory && !e.name.startsWith(".")).map((e) => e.name);
    const other = await databasesOfAnotherConverter(src, realDatabases);
    if (!other) return realDatabases;
    // Removed at the end, and at Ctrl-C (which runs no "unload": the second critic of 2026-12-10, finding 10; runFolder).
    const clone = (await runFolder("albula test databases ")).path;
    const c0 = performance.now();
    for (const n of names) {
      const r = await new Deno.Command("/bin/cp", { args: ["-c", "-R", `${realDatabases}/${n}`, `${clone}/${n}`], stdout: "null", stderr: "piped" }).output();
      if (!r.success) fail(`the databases' working copies are of another converter or reader than this code's (converter ${converter}), and they could not be cloned for the tests (${new TextDecoder().decode(r.stderr).trim()}); nothing was run, so nothing was written into them.`);
    }
    console.log(`The databases hold working copies of another converter or reader than this code's (converter ${converter}), or copies an opening would make again, in ${other} of ${names.length} databases: the tests use clones of them (${((performance.now() - c0) / 1000).toFixed(0)} s to make), removed after the run.`);
    return clone;
  })();
  // A SETTINGS FOLDER OF THE TESTS' OWN (critic 2026-11-17, qa/2026-11-17-settings-by-module.md finding 7: the WebKit tests'
  // server wrote its session log into the real settings folder): nothing a test run does reaches ~/.config/albula. The
  // tests that read the real databases are told where they are (ALBULA_TEST_DATABASES, read above from the real settings).
  const testSettings = (await runFolder("albula test settings ")).path;
  const env = { ALBULA_REPO: repo, NO_COLOR: "1", ALBULA_VERSION1_FIXTURE: `${data}/version1-fixture`, ALBULA_BIDS_SAMPLE: `${data}/openneuro/ds001226`,
    ALBULA_VOLUME_FILE_SAMPLE: `${data}/registration-check/CON04-b0.nrrd`, ALBULA_TEST_DATABASES: testDatabases, ALBULA_SETTINGS_DIR: testSettings };
  const solo = browserTests.filter((f) => f.endsWith(".solo.ts"));
  // THE ORDINARY TESTS SPLIT, the same tests (the tests made faster, steps 2 and 2b, TESTS-FASTER-PLAN.md). The Deno
  // side's test files in four processes, round the list, each with a settings folder of its own (one of them,
  // core/server/modules.test.ts, rewrites the settings file it is given while it runs, and a folder on disk is shared by
  // processes). The build's own tests (tools/build.test.ts; they never read or write the settings folder) in five
  // processes, by name: the eight longest, each making a full build, are named "build (full build, A): …" to "… D)", two
  // to a letter, a process to a letter; every other one is "build: …" and runs in the fifth.
  // AND A COUNT, FROM DENO ITSELF (critic 2026-11-21, qa/2026-11-21-tests-step-2b.md finding 1: lines of the file can be
  // counted wrong): each part's summary says how many tests it ran and how many it filtered out, which is every test the
  // file registered, however it was written; that number must be the same in all five, and the five together must run all
  // of them, or the suite fails (Deno's filter has no "none of these"; a first try lost 14 tests without a word).
  const denoTests = denoFiles.filter((f) => f.endsWith(".test.ts"));
  const DENO_GROUPS = 4;
  const BUILD_LETTERS = ["A", "B", "C", "D"];
  const buildTestFile = `${d.tools}/build.test.ts`;
  const runs: { what: string; args: string[]; settings?: boolean; build?: true }[] = testLargest ? [] : [
    ...Array.from({ length: DENO_GROUPS }, (_, g) => ({
      what: `Deno side, part ${g + 1} of ${DENO_GROUPS}`, settings: true,
      args: ["test", "--frozen", "--config", config, "-A", ...denoTests.filter((_, i) => i % DENO_GROUPS === g)],
    })),
    ...BUILD_LETTERS.map((l, g) => ({
      what: `the build, part ${g + 1} of ${BUILD_LETTERS.length + 1}`, build: true as const,
      args: ["test", "--frozen", "--config", config, "-A", "--filter", `build (full build, ${l}):`, buildTestFile],
    })),
    { what: `the build, part ${BUILD_LETTERS.length + 1} of ${BUILD_LETTERS.length + 1}`, build: true as const,
      args: ["test", "--frozen", "--config", config, "-A", "--filter", "/^build: /", buildTestFile] },
    { what: "page code", args: ["test", "--no-remote", "--config", browserTestsConfig, "-A", ...browserTests.filter((f) => f.endsWith(".test.ts"))] },
  ];
  const alone = solo.filter((f) => testLargest === /-largest\.solo\.ts$/.test(f))
    .map((f) => ({ what: `${testLargest ? "alone" : "beside the others"}: ${f.slice(src.length + 1)}`, args: ["test", "--no-remote", "--config", browserTestsConfig, "-A", "--v8-flags=--expose-gc", f] }));
  const totals = { passed: 0, failed: 0, ignored: 0 };
  let ok = true;
  const report = (what: string, r: Awaited<ReturnType<typeof run>>, secs: string) => {
    const text = r.stdout.replace(/\x1b\[[0-9;]*m/g, "");
    console.log(`── ${what} (${secs} s) ──`);
    console.log(text.trimEnd());
    if (r.stderr.trim()) console.error(r.stderr.trimEnd());
    // A test with steps adds "(N steps)" after a number (critic, finding 2). Deno's own summary is the LAST such line
    // (re-check, case 18: a test may print one like it).
    const m = [...text.matchAll(new RegExp(/(\d+) passed(?: \(\d+ steps?\))? \| (\d+) failed(?: \(\d+ steps?\))?(?: \| (\d+) ignored(?: \(\d+ steps?\))?)?(?: \| (\d+) filtered out)?/.source, "g"))].at(-1);
    totals.passed += Number(m?.[1] ?? 0);
    totals.failed += Number(m?.[2] ?? 0);
    totals.ignored += Number(m?.[3] ?? 0);
    if (!r.ok || !m) ok = false;
    const ran = Number(m?.[1] ?? 0) + Number(m?.[2] ?? 0) + Number(m?.[3] ?? 0);
    return { ran, registered: m ? ran + Number(m[4] ?? 0) : undefined };
  };
  let buildRan = 0;
  const buildRegistered: (number | undefined)[] = [];
  // The memory tests in Deno (*.solo.ts), one after another. On --test the release check runs BESIDE the ordinary tests
  // (the tests made faster, step 4; Ron, 2026-11-21: "1: yes"): measured first, its memory from load 10 to 100 rose 16.9
  // and 24.0 MB alone, 18.9 and 21.7 MB beside them, and it passed each time (TESTS-FASTER-PLAN.md). The largest volume's
  // (--test-release) still runs with nothing beside it. The WebKit memory checks below stay alone: each counts every
  // WebKit process started after it.
  const soloOneByOne = async () => {
    for (const x of alone) {
      const s0 = performance.now();
      const r = await run(deno, x.args, { env });
      report(x.what, r, ((performance.now() - s0) / 1000).toFixed(1));
    }
  };
  await Promise.all([...runs.map(async (x) => {
    const s0 = performance.now();
    const own = x.settings ? await runFolder("albula test settings ") : undefined;
    const r = await run(deno, x.args, { env: own ? { ...env, ALBULA_SETTINGS_DIR: own.path } : env }).finally(() => own?.drop());
    const n = report(x.what, r, ((performance.now() - s0) / 1000).toFixed(1));
    if (x.build) { buildRan += n.ran; buildRegistered.push(n.registered); }
  }), ...(testLargest ? [] : [soloOneByOne()])]);
  // EVERY BUILD TEST RAN, in one of the five parts (the count above).
  if (!testLargest) {
    const held = new Set(buildRegistered);
    const total = buildRegistered[0];
    if (held.size !== 1 || total === undefined) {
      ok = false;
      console.error(`THE BUILD'S TESTS COULD NOT BE COUNTED: its parts gave ${buildRegistered.map((x) => x ?? "no summary").join(", ")} tests in all (a part that stopped before its summary?).`);
    } else if (buildRan !== total) {
      ok = false;
      console.error(`NOT ALL THE BUILD'S TESTS RAN: ${buildRan} of the ${total} that ${buildTestFile} registers. A test named neither "build: …" nor "build (full build, A to D): …" runs in none of the parts, or one named for two runs twice.`);
    }
  }
  if (testLargest) await soloOneByOne();
  // In WebKit, where the app runs (Ron, 2026-11-12: "make WebKit part of the regular test run"): step 1's memory and
  // drawing test in a WebKit window (webkit-release.ts), alone: the small MR on --test, the 836 MB CT on
  // --test-release. It judges what the view drew, that a released scan's memory is reused, that memory stays at one
  // load's worth, and that the ledger is empty at the end. Counted as one test per scan. On --test also the float
  // diffusion scan (Ron, 2026-11-14, shortly before 23:19, switching on the half-float function that passes on it).
  // MEMORY BY ITS TREND (Ron, 2026-11-15: "yes, 1 to 3"; qa/2026-11-15-memory-trend.md): 60 loads, a reading every 5,
  // the slope from load 20 (memory peaks around load 10, then falls; a line from there hid a small leak), judged on both
  // scans against a tenth of a load per load (Ron, 2026-11-15: "yes, start at load 20 and judge both"; measured
  // qa/2026-11-15-memory-trend.md). The CT on --test-release: reported, its slope not measured yet.
  for (const scan of testLargest ? [{ args: [], what: "the 836 MB CT" }] : [{ args: ["--small", "--judge-trend"], what: "the small MR" }, { args: ["--float", "--judge-trend"], what: "the float diffusion scan" }]) {
    const s0 = performance.now();
    // THE WINDOW DRAWS ONLY WHILE THE DISPLAY IS AWAKE (2026-11-13, 18:04: with the display asleep the test stopped after
    // its third round and waited for good): caffeinate wakes the display and keeps it awake while the test runs, and
    // the test is stopped at a time limit (small MR about 50 s; the CT a few minutes) rather than waiting for ever.
    const limit = testLargest ? 20 * 60_000 : 5 * 60_000;
    // (caffeinate runs beside the test, not around it: stopping it at the limit would leave the test running.)
    const awake = new Deno.Command("/usr/bin/caffeinate", { args: ["-d", "-u", "-t", String(limit / 1000)], stdout: "null", stderr: "null" }).spawn();
    let r = await run(deno, ["run", "-A", "--unstable-ffi", `${d.tools}/webkit-release.ts`, ...scan.args, ...(testLargest ? ["--loads", "20"] : ["--loads", "60", "--every", "5", "--from", "20"])], { env, timeoutMs: limit });
    // GREW OVER 60 LOADS: MEASURED AGAIN OVER 160, AND THAT JUDGES (2026-12-22): WebKit's own memory goes up and down by 50 MB, so
    // once in eight suites 40 loads gave 0.4 MB a load, and 160 loads gave 0.0; a leak keeps growing and fails both.
    if (!testLargest && !r.timedOut && /JUDGED: memory grew/.test(r.stdout)) {
      console.log(`── in WebKit, ${scan.what}: ${/JUDGED: .*/.exec(r.stdout)![0]}; measured again over 160 loads ──`);
      try { awake.kill(); } catch { /* already gone */ }
      const longer = new Deno.Command("/usr/bin/caffeinate", { args: ["-d", "-u", "-t", "600"], stdout: "null", stderr: "null" }).spawn();
      r = await run(deno, ["run", "-A", "--unstable-ffi", `${d.tools}/webkit-release.ts`, ...scan.args, "--loads", "160", "--every", "10", "--from", "20"], { env, timeoutMs: 10 * 60_000 });
      try { longer.kill(); } catch { /* already gone */ }
      await longer.status;
    }
    try { awake.kill(); } catch { /* already gone */ }
    await awake.status;
    const judged = /JUDGED: .*/.exec(r.stdout)?.[0] ??
      (r.timedOut ? `stopped after ${limit / 60_000} minutes without a judgment (${await screenLocked() ? "the screen is locked: its windows are hidden, and the WebKit window stalled under the lock in three of six runs on 2026-11-15" : "the WebKit window draws only while the display is awake"})` : "no judgment was given");
    console.log(`── alone: in WebKit, ${scan.what} (${((performance.now() - s0) / 1000).toFixed(1)} s) ──\n${judged}`);
    if (r.ok && /JUDGED: drawn right/.test(judged)) totals.passed++;
    else {
      totals.failed++;
      ok = false;
      console.error(r.stdout.slice(-3000) + r.stderr.slice(-1500));
    }
  }
  // The page under test (below), built once by the face's step and used by the link switches' step after it.
  const testPage = arg("--out") ? out : `${d.out}-test`;
  let pageBuilt = false;
  // THE FACE IN WEBKIT (STEP-3.md, "The face runs in the app's own WebKit"; 2026-11-14): Load / Save's Database…, a series
  // opened by a double-click as a person opens it, and what every slice view drew checked against the voxels
  // (webkit-face.ts). Reads only. Counted as one test.
  {
    const s0 = performance.now();
    const limit = 2 * 60_000;
    const awake = new Deno.Command("/usr/bin/caffeinate", { args: ["-d", "-u", "-t", String(limit / 1000)], stdout: "null", stderr: "null" }).spawn();
    // THE PAGE UNDER TEST, BUILT FOR THIS RUN (critic 2026-11-15 door, finding 1: the face test served whatever was in the
    // served folder, Ron's running build, so a page change was not tested): the code as it is now, built into a folder of
    // the test run's own (--out when given, else beside the served one), never the folder a running server serves.
    const built = await run(deno, ["run", "-A", `${d.tools}/build.ts`, "--out", testPage], { env, timeoutMs: limit });
    pageBuilt = built.ok;
    const r = built.ok ? await run(deno, ["run", "-A", "--unstable-ffi", `${d.tools}/webkit-face.ts`, "--page", testPage], { env, timeoutMs: limit })
      : { ...built, ok: false, stdout: `the page under test could not be built:\n${built.stdout}${built.stderr}` };
    try { awake.kill(); } catch { /* already gone */ }
    await awake.status;
    const judged = /JUDGED: .*/.exec(r.stdout)?.[0] ?? (r.timedOut ? "stopped after 2 minutes without a judgment" : "no judgment was given");
    console.log(`── alone: the face in WebKit (${((performance.now() - s0) / 1000).toFixed(1)} s) ──\n${r.stdout.trim().split("\n").filter((l) => !l.startsWith("JUDGED")).join("\n")}\n${judged}`);
    if (r.ok && /JUDGED: drawn right/.test(judged)) totals.passed++;
    else {
      totals.failed++;
      ok = false;
      console.error(r.stdout.slice(-3000) + r.stderr.slice(-1500));
    }
  }
  // THE LINK SWITCHES FOLLOW A SCENE'S LAYOUT, IN WEBKIT (CORE-DESIGN-PLAN.md, seventh draft, piece A4; the slim-core
  // review, finding 9): a saved scene of two rows opened from Four-Up shows both switches without a click, and Four-Up
  // chosen again hides them (webkit-scene-links.ts). A run of its own, not inside the face's (its two-minute limit and
  // single count would hide a step dropped: the plan's critic, finding 8), counted as one more test.
  // ON A CLONE, ALWAYS (the plan's rule, "No test writes into the real databases"; its critic, finding 1): opening a saved
  // scene may write (label copies, a copy made again), so the database it opens is cloned for this run (cp -c -R, about
  // 18 s for SlicerAlbulaMain, 2026-12-12) and removed after it; the step refuses the real folder. Before and after, the
  // real database's scene folder, record file, label copies, working copies and cache are read (names, sizes, modification
  // times; build-lib.ts databaseStamp; critic 2026-12-13, finding 6): they must be unchanged.
  // The scene: PD-1-Lung-00016's "Two Studies · AI segmentations" in SlicerAlbulaMain, named by its identifier, not its
  // name (Ron adds results and versions to this patient).
  {
    const s0 = performance.now();
    // Its own time limit, from the first measured runs (2026-12-12: the step itself 22 s, the scene opened in 15 s from a fresh clone; three minutes leave room for a cold disk).
    const limit = 3 * 60_000;
    const sceneDb = "SlicerAlbulaMain", sceneUid = "2.25.54570908386774521388806705909797757635";
    const realDb = `${realDatabases}/${sceneDb}`;
    const before = await databaseStamp(realDb);
    // Removed after the check, and at Ctrl-C (critic 2026-12-13, finding 12: runFolder).
    const { path: clone, drop } = await runFolder("albula scene check databases ");
    const awake = new Deno.Command("/usr/bin/caffeinate", { args: ["-d", "-u", "-t", String(limit / 1000)], stdout: "null", stderr: "null" }).spawn();
    let r: { ok: boolean; stdout: string; stderr: string; timedOut?: boolean };
    const cloned = await new Deno.Command("/bin/cp", { args: ["-c", "-R", `${testDatabases}/${sceneDb}`, `${clone}/${sceneDb}`], stdout: "null", stderr: "piped" }).output();
    const c1 = performance.now();
    if (!cloned.success) r = { ok: false, stdout: `the database ${sceneDb} could not be cloned for the check (${new TextDecoder().decode(cloned.stderr).trim()}); nothing was run.`, stderr: "" };
    else if (!pageBuilt) r = { ok: false, stdout: "the page under test was not built (the face's step says why)", stderr: "" };
    else r = await run(deno, ["run", "-A", "--unstable-ffi", `${d.tools}/webkit-scene-links.ts`, "--page", testPage, "--database", sceneDb, "--scene", sceneUid, "--real", realDatabases],
      { env: { ...env, ALBULA_TEST_DATABASES: clone }, timeoutMs: limit });
    try { awake.kill(); } catch { /* already gone */ }
    await awake.status;
    drop();
    const after = await databaseStamp(realDb);
    const changed = stampChanges(before, after);
    const judged = changed.length ? `JUDGED: the real database ${sceneDb} changed during the check: ${changed.slice(0, 20).join(", ")}${changed.length > 20 ? ` and ${changed.length - 20} more` : ""}`
      : /JUDGED: .*/.exec(r.stdout)?.[0] ?? (r.timedOut ? `stopped after ${limit / 1000} s without a judgment` : "no judgment was given");
    console.log(`── alone: the link switches follow a scene's layout, in WebKit, on a clone (${((performance.now() - s0) / 1000).toFixed(1)} s, ${((performance.now() - c1) / 1000).toFixed(1)} s after the clone) ──\n${r.stdout.trim().split("\n").filter((l) => !l.startsWith("JUDGED")).join("\n")}\n${judged}\nThe real ${sceneDb}: its scene folder, record file, label copies, working copies and cache read before and after (${before.length} entries), ${changed.length ? "CHANGED" : "unchanged"}.`);
    if (r.ok && !changed.length && /JUDGED: shown and hidden by the layout/.test(judged)) totals.passed++;
    else {
      totals.failed++;
      ok = false;
      console.error(r.stdout.slice(-3000) + r.stderr.slice(-1500));
    }
  }
  const secs = ((performance.now() - t0) / 1000).toFixed(1);
  await frozenAfter();
  console.log(`In all: ${totals.passed} passed, ${totals.failed} failed, ${totals.ignored} left out, ${secs} s.`);
  if (!ok || totals.failed > 0) fail(`the tests failed (${secs} s).`);
  if (totals.ignored > 0) fail(`${totals.ignored} test(s) left themselves out; on this run every test must run (${secs} s).`);
  console.log(`TESTS PASSED in ${secs} s.`);
  Deno.exit(0);
}

// Where it writes: resolved through every link, then refused if it is a protected place.
const outReal = await realOrPlanned(out);
const srcReal = await realOrPlanned(src);
const why = whyRefused(outReal, home, [srcReal, await realOrPlanned(repo)]);
if (why) fail(`${out} (really ${outReal}) is refused: ${why}. Nothing was written.`);

// 1. The type check, in three parts (see "Which files are which").
if (browserFiles.filter((f) => f.startsWith(`${pageDir}/`)).length === 0) fail(`no .ts files in ${pageDir}.`);
const tc0 = performance.now();
const checks = [
  { side: "page code (browser and WebGPU types, no Deno)", files: browserFiles, args: ["check", "--no-remote", "--config", browserConfig] },
  { side: "tests of page code (browser, WebGPU and Deno types)", files: browserTests, args: ["check", "--no-remote", "--config", browserTestsConfig] },
  { side: "Deno (Deno types, no browser)", files: denoFiles, args: ["check", "--frozen", "--config", config] },
];
for (const c of checks) {
  if (c.files.length === 0) continue;
  const r = await run(deno, [...c.args, ...c.files]);
  if (!r.ok) {
    console.error(r.stdout + r.stderr);
    // ONLY TEST FILES AT FAULT (the 2026-11-28 start, a test's type error; see stopping() above): every place Deno names is
    // a test file's, so the page is built and the fault said as a warning, on a build that is not a test run.
    const at = [...(r.stdout + r.stderr).replace(/\x1b\[[0-9;]*m/g, "").matchAll(/at (file:\/\/\S+?):\d+:\d+/g)].map((m) => decodeURIComponent(new URL(m[1]).pathname));
    const ofTests = at.length > 0 && at.every((p) => isTest(p.slice(p.lastIndexOf("/") + 1)));
    if (!ofTests || stopping([...new Set(at)].map((p) => `${p.startsWith(`${src}/`) ? p.slice(src.length + 1) : p} does not pass the type check, ${c.side} (above)`)).length) {
      fail(`the type check failed, ${c.side}. Nothing was written to ${out}.`);
    }
  }
}
const tcSecs = ((performance.now() - tc0) / 1000).toFixed(1);
console.log(`Type check ${testWarnings.length ? "passed but for the test files warned of above" : "passed"}: ${browserFiles.length} page-code file(s), ${browserTests.length} test file(s) of it, ${denoFiles.length} Deno file(s), ${tcSecs} s.${checksSkipped ? " The modules' structure: not checked again, no file changed since it last passed." : ""}`);

if (commitCheck) {
  console.log(`CHECKS PASSED: the modules' structure and the type check of ${src}; nothing was built.`);
  Deno.exit(0);
}

// 2. The stamp.
const when = new Date().toLocaleString("en-US", {
  month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});
async function commitOf(dir: string, label: string): Promise<string> {
  const sha = await run("git", ["-C", dir, "rev-parse", "--short", "HEAD"], { cwd: dir });
  if (!sha.ok) return `${label}no commit`;
  const top = await run("git", ["-C", dir, "rev-parse", "--show-toplevel"], { cwd: dir });
  const dirty = await run("git", ["-C", dir, "status", "--porcelain", "--", top.ok ? top.stdout.trim() : "."], { cwd: dir });
  return label + sha.stdout.trim() + (dirty.ok && dirty.stdout.trim() ? "+" : "");
}
const stamp = `${when} ${await commitOf(src, "")} · tools ${await commitOf(d.tools, "")}`;
const tag = stamp.replace(/[^A-Za-z0-9]/g, "-");

// 3. The bundle, into a staging folder beside --out; --out is replaced only when everything is there.
const parent = outReal.slice(0, outReal.lastIndexOf("/")) || "/";
await Deno.mkdir(parent, { recursive: true });
const staging = `${outReal}.staging-${Deno.pid}`;
await Deno.remove(staging, { recursive: true }).catch(() => {});
await Deno.mkdir(staging);
const bundle = await run(deno, [
  "run", "-A", "--frozen", "--config", config, "npm:esbuild", `${pageDir}/main.ts`,
  "--bundle", "--format=iife", "--target=es2022", "--log-level=warning",
  `--define:__BUILD_ID__=${JSON.stringify(stamp)}`,
  `--outfile=${staging}/albula.js`,
]);
// The helper threads' program (core/unpack-worker.ts: unpacking a copy's pieces, 2026-11-14), beside the page.
const worker = bundle.ok ? await run(deno, [
  "run", "-A", "--frozen", "--config", config, "npm:esbuild", `${src}/core/unpack-worker.ts`,
  "--bundle", "--format=esm", "--target=es2022", "--log-level=warning",
  `--outfile=${staging}/unpack-worker.js`,
]) : bundle;
if (!bundle.ok || !worker.ok) {
  await Deno.remove(staging, { recursive: true }).catch(() => {});
  console.error(bundle.stdout + bundle.stderr + worker.stdout + worker.stderr);
  fail(`the bundler failed. Nothing was changed in ${out}.`);
}
const html = await Deno.readTextFile(`${pageDir}/index.html`);
if (!html.includes(`src="./albula.js"`)) {
  await Deno.remove(staging, { recursive: true }).catch(() => {});
  fail(`${pageDir}/index.html does not load ./albula.js.`);
}
await Deno.writeTextFile(`${staging}/index.html`, html.replace(`src="./albula.js"`, `src="./albula.js?build=${tag}"`));
await Deno.writeTextFile(`${staging}/build-stamp.txt`, stamp + "\n");
// The modules of this build, read by the server and the page at start (core/server/modules.ts MODULES_FILE).
await Deno.writeTextFile(`${staging}/modules.json`, JSON.stringify(modulesFile, null, 2) + "\n");

// The window's frame (step 3a): its style sheet and its pictures (Wendy Plesniak's set, with its license files), beside
// the page. Only plain files are copied; a link inside the set stops the build.
async function copyTree(from: string, to: string): Promise<number> {
  await Deno.mkdir(to, { recursive: true });
  let n = 0;
  for await (const e of Deno.readDir(from)) {
    if (e.isSymlink) {
      await Deno.remove(staging, { recursive: true }).catch(() => {});
      fail(`${from}/${e.name} is a link; the page is built from plain files only. Nothing was changed in ${out}.`);
    }
    if (e.isDirectory) n += await copyTree(`${from}/${e.name}`, `${to}/${e.name}`);
    else if (e.isFile) { await Deno.copyFile(`${from}/${e.name}`, `${to}/${e.name}`); n++; }
  }
  return n;
}
await Deno.copyFile(`${src}/core/frame/frame.css`, `${staging}/frame.css`);
const pictures = await copyTree(`${src}/core/frame/pictures`, `${staging}/pictures`);
// THE MANUAL (MANUAL.md; Ron, 2026-11-23: "B"): each module's albula/<module>/manual.md made into manual/<module>.html,
// with the contents and the list of modules that have a page, in the order of the modules' list.
{
  const { manualFiles } = await import("./manual.ts");
  const pages: { module: string; md: string }[] = [];
  for (const m of modulesFile!.modules) {
    const md = await Deno.readTextFile(`${src}/${m.id}/manual.md`).catch(() => undefined);
    if (md !== undefined) pages.push({ module: m.id, md });
  }
  await Deno.mkdir(`${staging}/manual`, { recursive: true });
  for (const [name, text] of manualFiles(pages)) await Deno.writeTextFile(`${staging}/manual/${name}`, text);
}

// Replace the old output only if it is one of ours (it has a build-stamp.txt) or absent.
let exists = true;
try { await Deno.lstat(outReal); } catch (e) { if (e instanceof Deno.errors.NotFound) exists = false; else throw e; }
if (exists) {
  let ours = true;
  try { await Deno.lstat(`${outReal}/build-stamp.txt`); } catch { ours = false; }
  if (!ours) {
    await Deno.remove(staging, { recursive: true }).catch(() => {});
    fail(`${out} exists and is not an earlier build (no build-stamp.txt); it was left alone.`);
  }
  await Deno.remove(outReal, { recursive: true });
}
await Deno.rename(staging, outReal);
const size = (await Deno.stat(`${outReal}/albula.js`)).size;
await frozenAfter();
console.log(`BUILT ${outReal}/index.html (albula.js, ${size} bytes; frame.css; ${pictures} pictures), build ${stamp}${testWarnings.length ? `; ${testWarnings.length} WARNING(S) about test files, above` : ""}`);

// --serve: the page, the working copies and the database module on this Mac, until the window is closed or Ctrl-C.
// WHAT THE SERVER MAY DO is one list (server-limits.ts, beside this tool), given to two walls: Deno's own limits and the
// Mac's sandbox, which holds every program the server starts too (Ron, 2026-11-13 evening: "make it the default ...
// Unify the mechanisms as much as possible"). It may write only in the databases' folders (step 2: the record files and,
// through the converter's own program, a series' missing working copy), its settings folder (the database chosen) and
// its scratch folder in the Mac's temporary folder (files only looked at), and the Trash (Delete…); a place named in the
// settings that is not a databases folder or a database by what it holds is left off (server-limits.ts placeProblem, so
// the server cannot widen its own list by writing its settings). It may start only Deno (the converter) and the programs
// named in albula/programs.ts (the Trash command, osascript for the Mac's open panel, df), and ask no other app to act.
// It may read anywhere but a short list of secret folders (what the person chooses, on a disc or a stick, is not known in
// advance; its requests read only what was chosen in this session, by token, load-save/server/take-in.ts); the network
// only on this Mac; the environment only a short list. --no-sandbox: Deno's limits alone (said when it starts).
if (Deno.args.includes("--serve")) {
  // (fileUrl: build-lib.ts, each part of the path encoded; critic 2026-11-21, piece 4b, finding 6)
  const settings = { ...await import(fileUrl(`${src}/core/server/settings-folder.ts`)) as { settingsFolder(): string },
    ...await import(fileUrl(`${src}/core/server/temporary.ts`)) as { scratchTop(): string } };
  // Each module's own part of the settings (Ron, 2026-11-17: each module owns its part); read as the file stands, before
  // the server carries a file of before 2026-11-17 forward (the reading is the same either way, settings.test.ts).
  const dbSettings = await import(fileUrl(`${src}/database/server/settings.ts`)) as { databasesFolder(): Promise<string>; readDatabaseSettings(): Promise<{ otherDatabases?: string[] }> };
  const lsSettings = await import(fileUrl(`${src}/load-save/server/settings.ts`)) as { downloadsFolder(): Promise<string> };
  const modulesOf = await import(fileUrl(`${src}/core/server/modules.ts`)) as { readModules(page: string): Promise<{ modules: unknown[] }>; whatRuns(file: unknown, off: string[]): { on: string[] } };
  const coreSettings = await import(fileUrl(`${src}/core/server/settings.ts`)) as { readCoreSettings(): Promise<{ off?: string[] }> };
  const { PROGRAMS } = await import(fileUrl(`${src}/programs.ts`)) as { PROGRAMS: Record<string, string> };
  const { serverLimits, denoFlags, sandboxProfile } = await import("./server-limits.ts");
  const scratch = settings.scratchTop();
  for (const f of [scratch, settings.settingsFolder()]) await Deno.mkdir(f, { recursive: true, mode: 0o700 });
  // The scratch folder holds the sandbox's rules while the server runs: it must be this user's and closed to others
  // (critic 2026-11-13 night, finding 12: /tmp/albula, when TMPDIR is not set, could be made by another user first).
  const st = await Deno.lstat(scratch);
  if (!st.isDirectory || st.uid !== Deno.uid() || ((st.mode ?? 0) & 0o022)) fail(`${scratch} is not a folder of this user's that others cannot write in; Albula's server does not start with it.`);
  // "RESTART NOW" (Ron, 2026-11-17, "A": Albula opens again in the same tab; albula/core/server/restart.ts): a server that
  // ends with the restart code is started again here, its limits made again from the settings as they now are; the page
  // goes on to the next start itself, so the browser is opened only the first time.
  const RESTART_CODE = 75;
  // The server running now (one per start; "Restart now" starts the next) and whether Albula's window was closed.
  let server: Deno.ChildProcess | undefined;
  let windowClosed = false;
  // HAVERSACK STARTS WITH ALBULA (Ron, 2026-11-22: "Always with Albula"; haversack-start.ts): looked after at every start of
  // the server while the AI segmentations module runs (critic 2026-11-22, qa/2026-11-22-haversack-start.md, finding 4: only
  // the first start did); the last Albula using the one Albula started stops it.
  const hv = await import(fileUrl(`${src}/ai-segmentations/server/haversack.ts`)) as {
    haversackPort(): number; TESTED_RELEASE: string; installSpec(extras: string): string; haversackExtras(developerTools: boolean): string; serveArgs(port: number): string[]; MODELS_FILE: string;
  };
  // One reading of haversack's port, the module's (finding 12: two readings could differ).
  const hvPort = hv.haversackPort();
  // Albula's own port: --port, else the server's default, 8792 (albula/server.ts; Ron, 2026-11-22, 14:39).
  const albulaPort = Number(Deno.args.includes("--port") ? Deno.args[Deno.args.indexOf("--port") + 1] : 8792);
  const developerTools = Deno.build.os === "darwin" && (() => {
    try { return new Deno.Command("/usr/bin/xcode-select", { args: ["-p"], stdout: "null", stderr: "null" }).outputSync().success; } catch { return false; }
  })();
  const { HaversackKeeper, loopbackWithoutProxy } = await import("./haversack-start.ts");
  loopbackWithoutProxy();
  const hvFolder = `${await Deno.realPath(`${d.tools}/..`)}/run/haversack`;
  const keeper = Deno.args.includes("--no-haversack") ? undefined : new HaversackKeeper({
    port: hvPort, albulaPort, folder: hvFolder, home: home ?? "", release: hv.TESTED_RELEASE,
    spec: hv.installSpec(hv.haversackExtras(developerTools)), serveArgs: hv.serveArgs(hvPort), developerTools, startFile: `${await Deno.realPath(src)}/ai-segmentations/server/${hv.MODELS_FILE}`,
  });
  // Albula stops: this start lets go of its haversack (Deno.exit fires "unload": the Dock app's window closed or quit, the
  // window here closed, the server ended). Ctrl-C in a terminal reaches haversack itself (one process group).
  if (keeper) globalThis.addEventListener("unload", () => keeper.release());
  // THE DOCK APP QUITS (tools/app.ts, 2026-11-22): it ends this start with SIGTERM when its window is closed; the server is
  // stopped as when the window closes here. (Windows has no SIGTERM to listen to; the Dock app is the Mac's.)
  const stopForApp = () => { windowClosed = true; try { server?.kill("SIGINT"); } catch { /* already stopped */ } };
  if (Deno.build.os !== "windows") Deno.addSignalListener("SIGTERM", stopForApp);
  // Quit (⌘Q) or a failure ends the Dock app with no word to this start (which it starts detached, so that ending the app
  // does not kill this start before it can stop the server): when the app's process is gone, Albula stops too.
  const appPid = Number(Deno.args[Deno.args.indexOf("--window-for") + 1]);
  if (Deno.args.includes("--window-for") && Number.isInteger(appPid) && appPid > 1) {
    setInterval(() => {
      if (windowClosed) return;
      try { Deno.kill(appPid, "SIGCONT"); } catch { stopForApp(); }
    }, 500);
  }
  for (let first = true; ; first = false) {
    // ONLY THE MODULES THAT WILL RUN (critic 2026-11-17, qa/2026-11-17-module-switching.md finding 3: their settings were
    // read, and could stop Albula, for modules switched off, and the server was let write in their places): which run is
    // decided as the server decides it (core/server/modules.ts), from the build's list and the core's part of the
    // settings; a module that does not run has nothing of it read, and no place of its is writable.
    let runs: (id: string) => boolean;
    try {
      const file = await modulesOf.readModules(outReal);
      const on = new Set(modulesOf.whatRuns(file, (await coreSettings.readCoreSettings()).off ?? []).on);
      runs = (id) => on.has(id);
    } catch (e) {
      fail(`Albula cannot start: ${(e as Error).message}`);
    }
    let dbPlaces: { databasesFolder?: string; otherDatabases: string[] } = { otherDatabases: [] }, downloads: string | undefined;
    try {
      if (runs("database")) dbPlaces = { databasesFolder: await dbSettings.databasesFolder(), otherDatabases: (await dbSettings.readDatabaseSettings()).otherDatabases ?? [] };
      if (runs("load-save")) downloads = await lsSettings.downloadsFolder();
    } catch (e) {
      // The server says the same in its own words and stops; said here, so nothing is started on a part it cannot read.
      fail(`Albula cannot start. ${(e as Error).message}`);
    }
    // haversack's password file may be read when the AI segmentations module runs, for the port it asks (2026-11-22).
    if (keeper) { const said = await keeper.ensure(runs("ai-segmentations")); if (said) console.log(said); }
    // A comma in a place's path (Ron, 2026-12-13: "b"): the server starts in the folder whose name holds it (limits.cwd);
    // a settings or scratch folder that cannot be named so stops the start, said; a database place is refused, said.
    const limits = await serverLimits({ home, deno, programs: Object.values(PROGRAMS), scratch, settings: settings.settingsFolder(), ...dbPlaces, downloads, ...(runs("ai-segmentations") ? { haversack: { port: hvPort } } : {}) })
      .catch((e) => fail(`Albula cannot start. ${(e as Error).message}`));
    for (const r of limits.refused) console.log(`NOT WRITABLE BY THE SERVER: ${r.place} (${r.why}).`);
    // Where the start leaves what it is doing about haversack, for the module's status (haversack.ts haversackState).
    limits.env.ALBULA_HAVERSACK_STATE = hvFolder;
    // Whose verdict is the server's: this start's own file (piece 3d, one writer per file).
    limits.env.ALBULA_HAVERSACK_START = String(Deno.pid);
    const serverArgs = [
      "run", "--no-config", "--no-lock", "--no-remote", ...denoFlags(limits),
      // (a full path: the server may start in another folder, limits.cwd)
      `${src.startsWith("/") ? src : `${Deno.cwd()}/${src}`}/server.ts`, "--page", outReal, "--restartable",
      // Another port than the default 8792: --serve --port <port>.
      ...(Deno.args.includes("--port") ? ["--port", Deno.args[Deno.args.indexOf("--port") + 1]] : []),
    ];
    let exe = deno, exeArgs = serverArgs, profile: string | undefined;
    if (Deno.args.includes("--no-sandbox")) {
      console.log("NOT in the Mac's sandbox (--no-sandbox): Deno's limits alone, which the programs the server starts do not keep to.");
    } else {
      // Rules left by servers that are gone (each is named for its process) are removed.
      for await (const e of Deno.readDir(scratch)) {
        const m = /^albula-server-(\d+)\.sb$/.exec(e.name);
        if (!m) continue;
        let alive = true;
        try { Deno.kill(Number(m[1]), "SIGCONT"); } catch { alive = false; }
        if (!alive) await Deno.remove(`${scratch}/${e.name}`).catch(() => {});
      }
      profile = `${await Deno.realPath(scratch)}/albula-server-${Deno.pid}.sb`;
      await Deno.writeTextFile(profile, sandboxProfile(limits), { mode: 0o600 });
      exe = "/usr/bin/sandbox-exec";
      exeArgs = ["-f", profile, deno, ...serverArgs];
      console.log(`In the Mac's sandbox: ${profile}`);
    }
    // Only the environment on the list is passed on (as Steve's hostile mode; finding 5): no keys or tokens of this shell.
    const started = Date.now();
    const p = new Deno.Command(exe, { args: exeArgs, ...(limits.cwd ? { cwd: limits.cwd } : {}), env: limits.env, clearEnv: true, stdout: "inherit", stderr: "inherit" }).spawn();
    server = p;
    // The Dock app gone while "Restart now" was between servers (critic 2026-11-22, qa/2026-11-22-dock-app.md, finding 4):
    // the new server is stopped at once, and this start ends with it.
    if (windowClosed) { try { p.kill("SIGINT"); } catch { /* already stopped */ } }
    // ALBULA OPENS ITSELF (Ron, 2026-11-14: a new key at every start): the server writes this start's start.html into its
    // settings folder (core/server/door.ts startKey), so the key is not on a command line. IN A WINDOW OF ITS OWN, on the
    // desktop the person is on, as the frozen app does (Ron, 2026-11-21: the browser's tab opened "in a different desktop.
    // Inconvenient", then "Own window"; tools/window.ts): closing the window stops the server, as quitting the app does.
    // --browser: in the default browser instead, as Jupyter does. --no-browser: not opened (the tests; Claude's browser pane).
    if (first && !Deno.args.includes("--no-browser")) {
      void (async () => {
        const file = `${settings.settingsFolder()}/start.html`;
        for (let i = 0; i < 300; i++) {
          const m = (await Deno.stat(file).catch(() => null))?.mtime?.getTime() ?? 0;
          if (m >= started - 1000) {
            if (Deno.args.includes("--browser")) { await new Deno.Command("/usr/bin/open", { args: [file] }).output(); return; }
            // --window-for <the app's process>: the Dock app (tools/app.ts) opens the window in its own process, so the
            // Dock and the menu bar say "Albula"; told where the start page is, on a line of its own (the key stays in it).
            if (Deno.args.includes("--window-for")) { console.log(`ALBULA START PAGE: ${file}`); return; }
            const win = new Deno.Command(deno, { args: ["run", "-A", "--unstable-ffi", `${d.tools}/window.ts`, "--start", file], stdout: "inherit", stderr: "inherit" }).spawn();
            const { code } = await win.status;
            // Closed by the person (the window's program ends well): Albula stops, as quitting the frozen app does. A
            // window that could not open leaves the server running, said, so the link can be opened by hand (critic
            // 2026-11-21, piece 4b, finding 3).
            if (code !== 0) { console.log(`Albula's window could not open (its program ended with ${code}); Albula keeps running: open the start link printed above, or ${file}.`); return; }
            windowClosed = true;
            try { server?.kill("SIGINT"); } catch { /* already stopped */ }
            return;
          }
          await new Promise((r) => setTimeout(r, 100));
        }
        // The Dock app waits for one line or the other (finding 9: it waited on after this had given up).
        console.log(Deno.args.includes("--window-for") ? "ALBULA START PAGE NOT WRITTEN in 30 seconds." : `The start page was not written; open the start link printed above.`);
      })();
    }
    const code = (await p.status).code;
    if (profile) await Deno.remove(profile).catch(() => {});
    if (windowClosed) { console.log("The window was closed: Albula stopped."); Deno.exit(0); }
    if (code !== RESTART_CODE) Deno.exit(code);
    console.log("Albula is starting again (Restart now).");
  }
}
