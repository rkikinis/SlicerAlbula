// WHAT ALBULA'S SERVER MAY DO: ONE LIST, TWO WALLS (Ron, 2026-11-13 evening: "make it the default and test the rest.
// Unify the mechanisms as much as possible."). The same list becomes Deno's own limits (the --allow-… flags) and the
// rules of the Mac's sandbox (sandbox-exec), so the two cannot drift apart: where it may write, which programs it may
// start, the network, the environment it gets. The programs are named once, in albula/programs.ts.
//
// What each wall does (after the critic of 2026-11-13 night, qa/2026-11-13-server-protection.md):
//   - The Mac's sandbox holds the server and the programs it starts directly (Deno's limits do not reach those).
//     Programs the system's launcher starts for it are not children and are not held, so nothing on the list may ask
//     the launcher or another app to act: the system's `open` is not on the list, and asking other apps by Apple Events
//     is refused (the Apple Events service is not reachable). Not closed: osascript's own code could still ask the
//     launcher directly (to be checked with the open panel by Ron before anything is denied there).
//   - Deno's limits are a first fence for the server's own code only: a Deno it starts is held by the sandbox alone.
//   - THE LIST CANNOT WIDEN ITSELF (finding 1: the server may write its settings, from which the list of databases comes):
//     a database place goes on the list only if it is a databases folder or a database by what it holds, and never a
//     system folder, the home folder, a folder above it, ~/Library or a hidden folder (placeProblem, below).
//   - A COMMA IN A PATH cannot cut a place in two (critic 2026-12-13, finding 1; Ron, 2026-12-13, about 07:33: "b", nothing
//     refused): the server starts in the folder whose name holds the comma and names the places with one relative to it
//     (writeFrom, below); a program with one is granted by its file name. Refused, in words, only what cannot be named so:
//     commas in two folders that are not one inside the other, a comma reached through a link (or written with a doubled
//     slash or other capital letters), a comma folder not made yet. WHICH OF TWO COMMA FOLDERS WINS does not depend on
//     chance: the settings and scratch folders first, then the databases folder, then the databases kept elsewhere in the
//     order they were added (manage.ts appends): a database added later is the one refused, never an earlier one. The
//     refusals reach the server (ALBULA_NOT_WRITABLE), and its Check says them (critic 2026-12-13, findings 4 and 9).
//   - Secrets: a short list of well-known folders and files is not read, and the environment is not passed on except a
//     short list (Steve's hostile mode passes the same names, ModuleServer/launch.ts). Not a promise that nothing secret
//     can be read: the server reads what the person chooses, anywhere.
//
// The sandbox's shape is Steve's ModuleServer "hostile mode" (SlicerLive origin/main, ModuleServer/sandbox/
// moduleserver-seatbelt.sb): allow by default, then deny what matters.

export interface ServerLimits {
  /** Folders the server and its programs may write in (Deno's --allow-write, and the sandbox's), real paths; the path as
   *  given is kept beside its real path where they differ (Deno compares the path as the code names it). */
  write: string[];
  /** THE FOLDER THE SERVER STARTS IN, when a place's path holds a comma: the deepest folder whose name holds one, as it
   *  really is. Deno is told the places with a comma relative to it (denoFlags); the sandbox keeps full paths. */
  cwd?: string;
  /** The Trash folders a deleted series goes to: the person's, and each other disk's that holds a database (the sandbox
   *  only: the Trash command moves the files, not the server's own code). */
  trash: string[];
  /** The programs it may start (Deno's --allow-run, and the sandbox's process-exec), as given and as real paths. */
  run: string[];
  /** The network: this Mac only (Deno: 127.0.0.1; the sandbox: localhost). */
  network: "this Mac";
  /** Never read (the sandbox only). */
  secrets: string[];
  /** HAVERSACK'S PASSWORD FILES (Ron, 2026-11-22, 12:54: "Read that one file"): the folder where haversack leaves the
   *  password of the server on each port (`<port>.token`); inside the secrets, these files alone may be read, nothing else
   *  of haversack's. Where haversack puts them by its own rule (haversack `cache_admin.py`:47-54, 335-337):
   *  HAVERSACK_CACHE_DIR, else $XDG_CACHE_HOME/haversack, else ~/.cache/haversack; then `serve`. The server is told it as
   *  ALBULA_HAVERSACK_TOKENS. */
  haversackTokens: string;
  /** The one password file the server may read (haversack's for its port), when the AI segmentations module runs and the
   *  folder is a plain full path; none otherwise (critic 2026-11-22, qa/2026-11-22-haversack-connection.md, findings 8, 9). */
  haversackToken?: string;
  /** The environment the server gets (all else is left out). */
  env: Record<string, string>;
  /** Places named in the settings that were left off the list, and why. */
  refused: { place: string; why: string }[];
  /** Folders where the server may only MAKE NEW FILES (Downloads, Ron 2026-11-14): never change, rename or delete a file
   *  already there (critic 2026-11-14 afternoon, finding 2: the person's own documents are there). The sandbox holds this;
   *  Deno's limits cannot say "new files only", so for Deno they are on the write list. A new file is written through a
   *  hidden part file of Albula's own (`.albula-<name>.part`), which it may write and remove; a scan that leaves as many
   *  files (DICOM, Ron 2026-11-15: "one folder at the top of Downloads") through a hidden part FOLDER of that name, in
   *  which it may write and remove, then renamed. */
  createOnly: string[];
}

/** A path judged where it really is: every link followed for the part of it that exists (for a path not made yet, the
 *  nearest existing folder above it), the rest added as written (critic 2026-11-14 afternoon, finding 1: a path not made
 *  yet was judged as written, so a link above it was not followed). */
async function real(p: string): Promise<string> {
  let head = p.replace(/\/+$/, "") || "/", tail = "";
  for (;;) {
    try {
      return `${(await Deno.realPath(head)).replace(/\/+$/, "")}${tail}` || "/";
    } catch {
      const i = head.lastIndexOf("/");
      if (i < 0) return p;
      tail = head.slice(i) + tail;
      head = head.slice(0, i) || "/";
    }
  }
}

/** A path with "." or ".." in it is judged by nothing: refused. */
const notPlain = (p: string) => p.split("/").some((x) => x === "." || x === "..");

const exists = (p: string) => Deno.stat(p).then(() => true, () => false);
const emptyFolder = async (p: string) => { for await (const _ of Deno.readDir(p)) return false; return true; };

/** The environment variables that are passed on (Steve's list, launch.ts KEEP), and Albula's own. */
const KEEP = ["HOME", "USER", "LOGNAME", "PATH", "TMPDIR", "LANG", "LC_ALL", "TZ", "SHELL", "DENO_DIR", "NO_COLOR"];

/** A COMMA IN A PATH (critic 2026-12-13, finding 1; Ron, 2026-12-13, about 07:33: "b"). Deno reads `--allow-write=a,b`
 *  and `--allow-run=a,b` as lists, so a comma anywhere in a path cut it in two: the server could not write in a database
 *  whose path held one, and Deno's fence let it write in the folder named by the part before the comma. A doubled comma
 *  is no escape (Deno 2.9.9, core/server/write-place.ts). So the server is started in the folder whose name holds the
 *  comma, and Deno is told the places with a comma relative to it, as the programs the server starts are
 *  (write-place.ts). Tried with Deno 2.9.9 (2026-12-13; tools/build.test.ts): a relative place is read against the
 *  starting folder as it really is, without links; "." and ".." are read; a path the code writes is compared as written,
 *  links not followed. What follows, refused in words (`refused`, or the start stopped for the settings or scratch
 *  folder), and nothing else:
 *   - commas in two folders of which neither holds the other ("/A, 1/db" and "/B, 2/db"): from one starting folder, the
 *     path to the second passes through its comma;
 *   - a place reached through a link at or above its comma (a folder "X, 1" that is a link, or one inside a link): the
 *     starting folder is read as it really is, so the path as written cannot be named;
 *   - a folder whose name holds a comma that does not exist yet (the server cannot start in it).
 *  A program with a comma in its folder's path is granted by its file name, its folder put first on the PATH it is found
 *  by (runFlag, below). Deno's permissions in a configuration file worked with a comma when tried (2026-12-13), but are
 *  marked experimental in Deno 2.9.9: not used. */

// WINDOWS' BACKSLASH (the critic of 2026-12-13, comma and SEG reader, finding 8): a Windows path (a drive letter, or a
// share's "\\\\") is split at "\\" and "/" alike, and joined with "\\" when written with backslashes only, so
// relativeTo("C:\\Users\\ron\\Data, 2026", "C:\\Users\\ron\\Data, 2026\\databases") is "databases", not
// "../C:\\…". Any other path at "/" only: on the Mac and Linux "\\" may be part of a folder's name. (On Windows a place is
// still refused as "not a full path", placeProblem: CROSS-PLATFORM-2026-11-20.md, section E.)
const isWindowsPath = (p: string) => /^[A-Za-z]:[\\/]/.test(p) || p.startsWith("\\\\");
const partsOf = (p: string) => p.split(isWindowsPath(p) ? /[\\/]/ : "/");
/** The separator a path is written with: "\\" for a Windows path with no "/", else "/". */
const separatorOf = (p: string) => isWindowsPath(p) && !p.includes("/") ? "\\" : "/";

/** The part of a path up to and including its last folder whose name holds a comma, or nothing. */
export function commaFolder(path: string): string | undefined {
  const parts = partsOf(path);
  let last = -1;
  parts.forEach((x, i) => { if (x.includes(",")) last = i; });
  return last < 0 ? undefined : parts.slice(0, last + 1).join(separatorOf(path));
}

/** Is `path` the folder `folder` or inside it? */
const within = (path: string, folder: string) => path === folder || path.startsWith(`${folder}/`) || (isWindowsPath(folder) && path.startsWith(`${folder}\\`));

/** `path` named from the folder `from` (both full paths without "." or ".."): "..", then the names below the common part. */
export function relativeTo(from: string, path: string): string {
  const a = partsOf(from).filter(Boolean), b = partsOf(path).filter(Boolean);
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  return [...Array(a.length - i).fill(".."), ...b.slice(i)].join(separatorOf(path)) || ".";
}

/** A PATH MADE FULL against the folder this program runs in, "." and ".." read (the critic of 2026-12-13, finding 7: a
 *  relative settings or temporary folder was passed on as written, and the server, started in a folder whose name holds a
 *  comma, read it from there). A full path is only tidied. */
export function fullPath(p: string, cwd: string = Deno.cwd()): string {
  const out: string[] = [];
  for (const x of (p.startsWith("/") ? p : `${cwd}/${p}`).split("/")) {
    if (!x || x === ".") continue;
    if (x === "..") out.pop();
    else out.push(x);
  }
  return `/${out.join("/")}`;
}

/** Why the server, starting in `start` (or not yet in any folder), cannot name `forms` (a place's paths, as given and as
 *  real), or nothing; and the folder it then starts in. */
async function writeFrom(forms: string[], start: string | undefined): Promise<{ why?: string; start?: string }> {
  let deepest = start;
  for (const f of forms) {
    const c = commaFolder(f);
    if (!c) continue;
    const realC = await Deno.realPath(c).catch(() => undefined);
    if (realC === undefined) return { why: `the folder “${c}” in its path, whose name has a comma, does not exist yet` };
    if (realC !== c) return { why: `${notAsItIs(c, realC)}; name it as it is, “${realC}${f.slice(c.length)}”` };
    if (deepest === undefined || within(c, deepest)) deepest = c;
    else if (!within(deepest, c)) return { why: `its path has a comma in “${c}”, and a place of the server's named before it (the settings or scratch folder, the databases folder, or a database added earlier) has one in “${deepest}”; the server can start in only one such folder, so put both under it, or rename one without a comma` };
  }
  return { start: deepest };
}

/** WHY A COMMA FOLDER'S PATH AS WRITTEN IS NOT THE FOLDER AS IT IS (the critic of 2026-12-13, finding 9: every such path was
 *  said to pass "through a link"): a doubled slash, other letter case (the Mac's disk does not tell "t" from "T"), or a
 *  link. `written`: the path up to the comma folder, as given; `real`: where it really is. */
export function notAsItIs(written: string, real: string): string {
  const tidy = written.replace(/\/{2,}/g, "/").replace(/\/+$/, "");
  const where = `its path reaches “${written}”, whose name has a comma`;
  if (tidy === real) return `${where}, with a doubled slash in it`;
  if (tidy.toLowerCase() === real.toLowerCase()) return `${where}, written with other capital letters than the folder's own name${tidy !== written ? " and a doubled slash" : ""}`;
  return `${where}, through a link`;
}

/** Why a place named in the settings may not go on the write list, or nothing. `kind`: the databases folder (holding
 *  databases) or one database kept elsewhere. A place that does not exist yet is judged by where it would be. */
export async function placeProblem(place: string, kind: "databases folder" | "database", home: string): Promise<string | undefined> {
  if (!place.startsWith("/")) return "it is not a full path";
  if (notPlain(place)) return "it has . or .. in it";
  const p = (await real(place)).replace(/\/+$/, "") || "/";
  const h = (await real(home)).replace(/\/+$/, "");
  const why = systemProblem(p, h);
  if (why) return why;
  if (!(await exists(p))) return undefined;
  if (!(await Deno.stat(p)).isDirectory) return "it is not a folder";
  if (kind === "database") return (await exists(`${p}/albula.sqlite`)) ? undefined : "it holds no database (no albula.sqlite)";
  // A databases folder holds databases, the shared provenance file, and hidden entries; nothing else.
  for await (const e of Deno.readDir(p)) {
    if (e.name.startsWith(".")) continue;
    if (/^provenance\.sqlite(-wal|-shm|-journal)?$/.test(e.name)) continue;
    if (e.isDirectory && await exists(`${p}/${e.name}/albula.sqlite`)) continue;
    // An empty folder holds nothing to protect (critic 2026-11-14, 3b finding 1: one left behind took the whole databases
    // folder off the list at the next start, and the server could write in no database).
    if (e.isDirectory && await emptyFolder(`${p}/${e.name}`)) continue;
    return `it holds “${e.name}”, which is not a database`;
  }
  return undefined;
}

/** Why a real path is not a place the server may write, by where it lies: compared WITHOUT REGARD TO LETTER CASE, as the
 *  Mac's disk compares names (critic 2026-11-14 afternoon, finding 1: "~/library/LaunchAgents" passed). */
function systemProblem(path: string, home: string): string | undefined {
  const p = path.toLowerCase(), h = home.toLowerCase();
  if (p === "/" || p === h || `${h}/`.startsWith(`${p}/`)) return "it holds the home folder";
  const forbidden = ["/System", "/Library", "/Applications", "/usr", "/bin", "/sbin", "/etc", "/private/etc", "/var", "/tmp", "/opt", "/cores", "/dev", "/Volumes/Macintosh HD", `${home}/Library`, `${home}/Applications`];
  for (const f of forbidden) { const l = f.toLowerCase(); if (p === l || p.startsWith(`${l}/`)) return `it is inside ${f}`; }
  // The Mac's private folders, except the per-user temporary folders (the tests' databases are there).
  if ((p === "/private" || p.startsWith("/private/")) && !p.startsWith("/private/var/folders/") && !p.startsWith("/private/tmp/")) return "it is inside the system's private folders";
  if (p.startsWith(`${h}/`) && p.slice(h.length + 1).split("/").some((part) => part.startsWith("."))) return "it is a hidden folder, or inside one";
  return undefined;
}

/** Why the place files are saved for the person (Save › As a file…; Ron, 2026-11-14: "add my iCloud Downloads folder to
 *  the places the server may write") may not go on the write list, or nothing. It comes from the settings, which the
 *  server writes, so it is judged as a database place is: a folder named Downloads, never a system folder, the home
 *  folder or a folder above it, nor a hidden one; inside ~/Library only iCloud Drive's own Downloads. */
export async function downloadsProblem(place: string, home: string): Promise<string | undefined> {
  // ONLY THE TWO DOWNLOADS FOLDERS (critic 2026-11-14 afternoon, finding 1: a rule by name, "a folder named Downloads",
  // let a settings file name one inside ~/Library, an app or version 1's databases): the person's Downloads, or iCloud
  // Drive's, judged where it really is and without regard to letter case; and, for the tests, a folder named Downloads in
  // the system's temporary folders. It must exist (the Mac makes both).
  if (!place.startsWith("/")) return "it is not a full path";
  if (notPlain(place) || /["\\]/.test(place)) return "it has . or .., or a quote or backslash, in it";
  if (!(await exists(place))) return "it does not exist";
  const p = (await real(place)).replace(/\/+$/, "") || "/";
  if (!(await Deno.stat(p)).isDirectory) return "it is not a folder";
  const h = (await real(home)).replace(/\/+$/, "");
  const lp = p.toLowerCase(), lh = h.toLowerCase();
  if (lp === `${lh}/downloads` || lp === `${lh}/library/mobile documents/com~apple~clouddocs/downloads`) return undefined;
  if ((lp.startsWith("/private/var/folders/") || lp.startsWith("/private/tmp/")) && lp.endsWith("/downloads")) return undefined;
  return "it is neither your Downloads folder nor iCloud Drive's";
}

/** The disk's own Trash for a folder on another disk (/Volumes/<disk>/.Trashes/<user number>), or nothing. */
async function diskTrash(folder: string): Promise<string | undefined> {
  const m = /^(\/Volumes\/[^/]+)\//.exec(`${await real(folder)}/`);
  return m ? `${m[1]}/.Trashes/${Deno.uid()}` : undefined;
}

/** The limits for a server whose databases, settings and scratch places are these. */
export async function serverLimits(o: {
  /** The databases folder and the databases listed elsewhere: none while the database module does not run (critic
   *  2026-11-17, qa/2026-11-17-module-switching.md finding 3). */
  home: string; deno: string; programs: string[]; databasesFolder?: string; otherDatabases: string[]; settings: string; scratch: string;
  /** Where files saved for the person go (settings.ts downloadsFolder). */
  downloads?: string;
  /** The AI segmentations module runs and asks haversack on this port: its password file may be read. */
  haversack?: { port: number };
  env?: Record<string, string>;
}): Promise<ServerLimits> {
  const both = async (p: string) => [...new Set([p.replace(/\/+$/, "") || "/", await real(p)])];
  // Full paths before anything is judged or passed on (finding 7): the server may start in another folder (`cwd`).
  o = { ...o, settings: fullPath(o.settings), scratch: fullPath(o.scratch) };
  // A COMMA (above): the places whose paths hold one are named from one starting folder, the deepest folder whose name holds
  // a comma. The settings and the scratch folder first: the server cannot work without them, so one that cannot be named
  // stops the start, said; then the databases, then Downloads, each refused in words if it cannot be named.
  let start: string | undefined;
  for (const [what, f] of [["settings folder", o.settings], ["scratch folder", o.scratch]] as const) {
    const w = await writeFrom(await both(f), start);
    if (w.why) throw new Error(`Its ${what}, “${f}”, cannot be written by the server: ${w.why}.`);
    start = w.start;
  }
  const refused: { place: string; why: string }[] = [];
  const places: string[] = [];
  for (const [place, kind] of [...(o.databasesFolder ? [[o.databasesFolder, "databases folder"]] : []), ...o.otherDatabases.map((d) => [d, "database"])] as [string, "databases folder" | "database"][]) {
    let why = await placeProblem(place, kind, o.home);
    if (!why) {
      const w = await writeFrom(await both(place), start);
      if (w.why) why = w.why;
      else start = w.start;
    }
    if (why) refused.push({ place, why });
    else places.push(place);
  }
  let createOnly: string[] = [];
  if (o.downloads) {
    let why = await downloadsProblem(o.downloads, o.home);
    const forms = await both(o.downloads);
    if (!why) {
      const w = await writeFrom(forms, start);
      if (w.why) why = w.why;
      else start = w.start;
    }
    if (why) refused.push({ place: o.downloads, why });
    else createOnly = forms;
  }
  const write = [...new Set((await Promise.all([...places, o.settings, o.scratch].map(both))).flat())];
  const home = await real(o.home);
  const trash = [`${home}/.Trash`, ...new Set((await Promise.all(places.map(diskTrash))).filter((t): t is string => !!t))];
  const given = o.env ?? Deno.env.toObject();
  const hvRoot = given.HAVERSACK_CACHE_DIR ? given.HAVERSACK_CACHE_DIR.replace(/^~(?=\/|$)/, home) : `${given.XDG_CACHE_HOME || `${home}/.cache`}/haversack`;
  const haversackTokens = `${await real(hvRoot)}/serve`;
  // Only a plain full path is opened (a quote broke the sandbox's rules; a relative path is not haversack's own rule here).
  const plainFolder = haversackTokens.startsWith("/") && !/["\\\n]/.test(haversackTokens);
  const haversackToken = o.haversack && plainFolder && Number.isInteger(o.haversack.port) ? `${haversackTokens}/${o.haversack.port}.token` : undefined;
  const env: Record<string, string> = { ...Object.fromEntries(Object.entries(given).filter(([k]) => KEEP.includes(k) || k.startsWith("ALBULA_"))), ALBULA_HAVERSACK_TOKENS: haversackTokens };
  // The settings and temporary folders the server is told, full (finding 7: read from its starting folder otherwise).
  for (const k of ["ALBULA_SETTINGS_DIR", "TMPDIR"]) if (env[k] && !env[k].startsWith("/")) env[k] = fullPath(env[k]);
  // THE PLACES REFUSED, AND WHY, told to the server (the critic of 2026-12-13, finding 4: said only in the terminal or the
  // Dock app's log, and Check then gave another reason): the Databases module's Check says them (not-writable.ts there).
  if (refused.length) env.ALBULA_NOT_WRITABLE = JSON.stringify(refused);
  const run = [...new Set((await Promise.all([o.deno, ...o.programs].map(both))).flat())];
  // A program whose path holds a comma: granted to Deno by its file name, found on the PATH, with its folder put first
  // (finding 1). The given path comes before its real path, so the name finds the path the code starts. Two different
  // programs of one name cannot both be found so: refused at the start, said.
  const byName = new Map<string, string>();
  const folders: string[] = [];
  for (const p of run.filter((x) => x.includes(","))) {
    const { name, folder } = splitProgram(p);
    if (name.includes(",")) throw new Error(`The program “${p}” has a comma in its own name, and the server's permission to start programs cannot name it.`);
    const first = byName.get(name);
    if (first !== undefined && (await real(first)) !== (await real(p))) throw new Error(`The programs “${first}” and “${p}” have the same name and commas in their paths, and the server's permission to start programs cannot tell them apart.`);
    if (first === undefined) byName.set(name, p);
    if (!folders.includes(folder)) folders.push(folder);
  }
  if (folders.length) env.PATH = [...folders, ...(env.PATH ? [env.PATH] : [])].join(PATH_SEPARATOR);
  return {
    write, ...(start ? { cwd: start } : {}), trash, refused, env, network: "this Mac", createOnly, haversackTokens, ...(haversackToken ? { haversackToken } : {}),
    run,
    secrets: [...new Set([...[".ssh", ".aws", ".gnupg", ".config/gcloud", ".config/gh", ".docker", ".kube", ".cache/haversack", ".netrc", ".modal.toml",
      ".git-credentials", ".npmrc", ".pypirc", ".claude.json", ".zsh_history", ".bash_history", "Library/Keychains", "Library/Cookies",
      "Library/Application Support/Google/Chrome", "Library/Safari", "Library/Mail", "Library/Messages"].map((s) => `${home}/${s}`), haversackTokens.replace(/\/serve$/, "")])],
  };
}

const PATH_SEPARATOR = Deno.build.os === "windows" ? ";" : ":";
/** A program's path as its folder and its file name. */
function splitProgram(p: string): { folder: string; name: string } {
  const cut = Math.max(p.lastIndexOf("/"), p.lastIndexOf("\\"));
  return { folder: p.slice(0, Math.max(cut, 1)), name: p.slice(cut + 1) };
}
/** A program as Deno's --allow-run names it: its path, or its file name when the path holds a comma (finding 1: its
 *  folder is then first on the server's PATH, serverLimits). */
const runFlag = (p: string) => p.includes(",") ? splitProgram(p).name : p;

/** Deno's own limits, from the list. */
export function denoFlags(l: ServerLimits): string[] {
  // The names it may read: those passed on, and Albula's own whether set or not (reading a name not allowed throws).
  // THE FREE MEMORY, the one reading of the system the server makes (step 5 piece 8b; Ron, 2026-11-20, decision 3: before a
  // scene's file is made, the memory it needs is compared with the Mac's free memory).
  return [`--allow-net=${l.network === "this Mac" ? "127.0.0.1" : ""}`, `--allow-env=${[...KEEP, "ALBULA_*"].join(",")}`,
    `--allow-run=${[...new Set(l.run.map(runFlag))].join(",")}`, "--allow-read", `--allow-write=${writeFlag(l)}`, "--allow-sys=systemMemoryInfo"];
}

/** Deno's write list: a place whose path holds a comma named from the folder the server starts in (serverLimits made sure
 *  it can be), every other by its full path. */
function writeFlag(l: ServerLimits): string {
  return [...new Set([...l.write, ...l.createOnly].map((w) => {
    if (!w.includes(",")) return w;
    const named = l.cwd && within(l.cwd, commaFolder(w)!) ? relativeTo(l.cwd, w) : undefined;
    if (!named || named.includes(",")) throw new Error(`The server's permission to write cannot name “${w}”.`);
    return named;
  }))].join(",");
}

const q = (p: string) => `"${p.replace(/["\\]/g, (c) => `\\${c}`)}"`;
/** A path as the start of a sandbox regular expression: every sign the expression would read as an instruction escaped. */
const rx = (p: string) => p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The Mac's sandbox rules (sandbox-exec's profile language), from the list. */
export function sandboxProfile(l: ServerLimits): string {
  return [
    ";; Albula's server in the Mac's sandbox, made by tools/server-limits.ts in version 2's folder from the one list of what it may do.",
    "(version 1)",
    "(allow default)",
    ";; secrets: a short list of well-known folders and files is not read",
    `(deny file-read* ${l.secrets.map((s) => `(subpath ${q(s)})`).join(" ")})`,
    ...(l.haversackToken ? [
      ";; haversack's password file for its port, and nothing else of haversack's (Ron, 2026-11-22: \"Read that one file\")",
      `(allow file-read* (literal ${q(l.haversackToken)}))`,
      // The two folders on the way may be looked up, not listed: Deno opens a path folder by folder when its permissions are
      // limited, and was refused at the first (2026-11-22, the sandbox test).
      `(allow file-read-metadata (literal ${q(l.haversackTokens.replace(/\/serve$/, ""))}) (literal ${q(l.haversackTokens)}))`,
    ] : []),
    ";; writing only in the databases, the settings, the scratch places, Downloads, the Trash, and /dev",
    "(deny file-write*)",
    `(allow file-write* ${[...l.write, ...l.trash, "/dev"].map((p) => `(subpath ${q(p)})`).join(" ")})`,
    ...(l.createOnly.length ? [
      ";; Downloads: new files only, never a file already there changed, renamed or deleted; Albula's own part files and part folders (and what is in them) written and removed",
      `(allow file-write-create ${l.createOnly.map((p) => `(subpath ${q(p)})`).join(" ")})`,
      `(allow file-write* ${l.createOnly.map((p) => `(regex #"^${rx(p)}/\\.albula-[^/]*\\.part(/.*)?$")`).join(" ")})`,
    ] : []),
    ";; only the listed programs start",
    "(deny process-exec)",
    `(allow process-exec ${l.run.map((p) => `(literal ${q(p)})`).join(" ")})`,
    ";; no other app is asked to act (Apple Events): the service that carries them is not reachable",
    '(deny mach-lookup (global-name "com.apple.coreservices.appleevents"))',
    ";; the network: this Mac only, and no local sockets of other programs",
    "(deny network*)",
    ...(l.network === "this Mac" ? ['(allow network-inbound (local ip "localhost:*"))', '(allow network-outbound (remote ip "localhost:*"))'] : []),
    "",
  ].join("\n");
}
