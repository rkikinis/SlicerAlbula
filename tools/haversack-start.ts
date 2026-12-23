// HAVERSACK STARTS WITH ALBULA (Albula version 2, 2026-11-22; Ron: "Always with Albula", DECISIONS.md 13:55). Used by the
// start (build.ts --serve), outside the server's sandbox, at every start of the server (the first and each "Restart now"),
// while the AI segmentations module runs.
//
// - haversack already answering on its port, started by the person: used as it is, never stopped by Albula.
// - nothing answering: haversack is INSTALLED ONCE INTO ALBULA'S OWN FOLDER (run/haversack/<release>/, a Python environment
//   uv makes "relocatable", so moving Albula's folder breaks nothing: tried 2026-11-22, moved and started with the network
//   cut), then started from there. Every later start needs no network (critic 2026-11-22, qa/2026-11-22-haversack-start.md,
//   finding 1: version 1's `uvx --from git+…@tag` asked GitHub at every start, so with no network haversack never started).
//   The code is installed from the release's commit (haversack.ts HAVERSACK_COMMIT), so it cannot change under Albula.
//   Version 1 started haversack with uvx at each start; this deviates for those two reasons.
// - another program on the port, or Albula's own port: nothing started, said.
// WHAT IT IS DOING is left for the server in run/haversack/<port>/, ONE WRITER PER FILE (Ron, 2026-11-22, 21:07: "Haversack
// writer: I agree with you"; SCORES-PLAN.md, piece 3d: one note written by every start lost one start's change when two
// wrote at once):
// - started.json: the haversack Albula started (installing, starting, running, ended with why; its process number),
//   written only by the start that installs and starts it;
// - start-<pid>.json: each start's own verdict (the person's own haversack; not started, and why; using the one Albula
//   started; starting it), written only by that start, removed when it lets go. The server reads its own start's
//   (haversack.ts haversackState), then started.json.
// STOPPED BY THE LAST ALBULA USING IT (finding 8: two Albula starts share one haversack): the starts using it are those
// whose own file says so and still run; the last one to let go stops it (SIGINT, as Ctrl-C: haversack then removes its
// password file; SIGTERM left it behind, tried 2026-11-22). A haversack an Albula left running (killed, finding 7) is
// recognized by started.json's process number and its command line, and used and stopped as Albula's.
// ITS OWN JOB FOLDER (the run's critic, finding 7): <temporary folder>/albula-haversack-<port> (--workdir; haversack's
// serve.py:7422 keeps its jobs in <temporary folder>/haversack-serve otherwise, where every haversack of the person keeps
// them, and takes over the unfinished ones it finds at its start). Not in Albula's folder: it also holds the cache of the
// scans sent, up to 8 GB (piece 3d's critic, finding 4). The result cache and the model files stay haversack's usual ones,
// shared. ONE START AT A TIME installs and starts it (<port>/install.lock; finding 2); the others wait and use it.
// THE ENVIRONMENT haversack and uv get: a short list (finding 5), never the shell's keys and tokens.
// WINDOWS: not started yet (no /bin/sh, no signals to the process as on the Mac; not tried there): the status gives the
// terminal line, as before (finding 11). Linux: as on the Mac.

const WIN = Deno.build.os === "windows";
const join = (...parts: string[]) => parts.join(WIN ? "\\" : "/");

/** What the keeper needs: haversack's port, Albula's own, its folder in Albula's (run/haversack), the release, what to
 *  install and haversack's own arguments. `developerTools`: Apple's command line developer tools are there (uv fetches
 *  haversack's parts with git, which a Mac has only with them; without them git asks to install them, finding 6). */
export interface KeeperOptions {
  port: number; albulaPort: number; folder: string; home: string;
  release: string; spec: string; serveArgs: string[]; developerTools: boolean;
  /** A Python file that starts haversack instead of its own command (the module's haversack-models.py: haversack's command
   *  line, with more models offered); without it, haversack's command. */
  startFile?: string;
  /** Seconds to wait for a started haversack's first answer (default 600: a first start loads much). */
  answerWithin?: number;
}

export type StateName = "installing" | "starting" | "running" | "ended" | "not-started" | "theirs";
/** A start's view, as the server gets it (haversack.ts HaversackState): its own verdict, or the started haversack's note. */
export interface State { state: StateName; at: string; port: number; why?: string; pid?: number; users?: number[] }
/** started.json: the haversack Albula started. `by`: the start that started it. */
export interface Started { state: "installing" | "starting" | "running" | "ended"; at: string; port: number; why?: string; pid?: number; by: number }
/** start-<pid>.json: one start's own verdict. `for`: the haversack it uses or started (its process number): a start counts
 *  as a user of that haversack only (piece 3d's critic, finding 1: a start whose haversack had ended still counted for the
 *  next one). "waits": another start installs or starts haversack (it holds install.lock); this one uses it once it answers. */
export interface Own { state: "theirs" | "not-started" | "uses" | "starts" | "waits"; at: string; port: number; why?: string; pid: number; for?: number }

/** This computer's own addresses never through a proxy: a start with HTTP_PROXY set (a hospital's network) otherwise sent
 *  its questions to haversack on 127.0.0.1 to the proxy (Deno's fetch follows the variables), and haversack was never seen
 *  to answer (tried 2026-11-22, the network cut by a proxy that does not exist). Set for this start and passed on to uv and
 *  haversack (childEnv). The server gets no proxy variables (server-limits.ts KEEP). */
export function loopbackWithoutProxy(): void {
  for (const k of ["NO_PROXY", "no_proxy"]) {
    const was = (Deno.env.get(k) ?? "").split(",").map((x) => x.trim()).filter(Boolean);
    Deno.env.set(k, [...new Set([...was, "127.0.0.1", "localhost", "::1"])].join(","));
  }
}

/** Whether something answers on the port, and whether it is haversack. */
export async function answers(port: number): Promise<"haversack" | "other" | "none"> {
  // Nothing listening: the connection is refused (Deno.errors.ConnectionRefused).
  try { (await Deno.connect({ hostname: "127.0.0.1", port })).close(); } catch (e) {
    return e instanceof Deno.errors.ConnectionRefused ? "none" : "other";
  }
  // A busy haversack may be slow to answer (finding 12): three tries before "another program".
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${port}/v1/health`, { signal: AbortSignal.timeout(2000) });
      const j = await r.json().catch(() => ({})) as { name?: unknown };
      return j.name === "haversack" ? "haversack" : "other";
    } catch { /* again */ }
  }
  return "other";
}

/** uv (which installs haversack): on the PATH, else where its installers and the usual package managers put it. */
export async function findUv(home: string, path = Deno.env.get("PATH") ?? ""): Promise<string | undefined> {
  const exe = WIN ? "uv.exe" : "uv";
  const dirs = [...path.split(WIN ? ";" : ":").filter(Boolean), join(home, ".local", "bin"), join(home, ".cargo", "bin"),
    ...(WIN ? [] : ["/opt/homebrew/bin", "/usr/local/bin"]), join(home, "miniconda3", "bin"), join(home, "anaconda3", "bin")];
  for (const d of dirs) if ((await Deno.stat(join(d, exe)).catch(() => null))?.isFile) return join(d, exe);
  return undefined;
}

/** The environment uv and haversack get: the short list, haversack's and uv's own settings, never a key, token or password. */
export function childEnv(given: Record<string, string>, uvDir: string): Record<string, string> {
  const LIST = ["HOME", "USER", "LOGNAME", "TMPDIR", "LANG", "LC_ALL", "LC_CTYPE", "HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY",
    "NO_PROXY", "http_proxy", "https_proxy", "all_proxy", "no_proxy", "SSL_CERT_FILE", "SSL_CERT_DIR", "REQUESTS_CA_BUNDLE",
    "CURL_CA_BUNDLE", "XDG_CACHE_HOME", "XDG_DATA_HOME", "HF_HOME", "TORCH_HOME", "CUDA_VISIBLE_DEVICES"];
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(given)) {
    if (/TOKEN|PASSWORD|SECRET|KEY|CREDENTIAL/i.test(k)) continue;
    if (LIST.includes(k) || k.startsWith("UV_") || k.startsWith("HAVERSACK_")) out[k] = v;
  }
  out.PATH = [uvDir, given.PATH ?? "", "/usr/bin", "/bin", "/usr/sbin", "/sbin"].filter(Boolean).join(":");
  return out;
}

/** Why a start or an install ended, in plain words, from the end of what it said. */
export function wordsFor(said: string, code: number | null, port: number, installing: boolean): string {
  if (/Address already in use|Errno 48|Errno 98/.test(said)) return `The segmentation server (haversack) could not start: another program took its port, ${port}. Albula tries again at its next start.`;
  if (/could not connect|failed to fetch|dns error|name or service not known|network is unreachable|connection refused|timed out|could not resolve host|tls handshake/i.test(said)) {
    return installing
      ? "The segmentation server (haversack) could not be installed: the internet could not be reached. It is installed once; Albula tries again at its next start."
      : "The segmentation server (haversack) could not start: it needed the internet, which could not be reached.";
  }
  return `The segmentation server (haversack) ${installing ? "could not be installed" : "stopped"}${code === null ? "" : ` (code ${code})`}. What it said is in Albula's folder, run/haversack/haversack.log.`;
}

function alive(pid: number): boolean {
  try { Deno.kill(pid, "SIGCONT"); return true; } catch { return false; }
}

/** The process is a haversack server (its command line), so a process number reused by another program is never stopped. */
function isHaversack(pid: number): boolean {
  if (WIN || !alive(pid)) return false;
  try {
    const o = new Deno.Command("/bin/ps", { args: ["-o", "command=", "-p", String(pid)], stdout: "piped", stderr: "null" }).outputSync();
    return /haversack(-models\.py)?\s+serve/.test(new TextDecoder().decode(o.stdout));
  } catch {
    return false;
  }
}

export class HaversackKeeper {
  readonly o: KeeperOptions;
  /** This start uses a haversack Albula started (it is in its users). */
  #mine = false;
  /** An install or a start of this keeper's is under way. */
  #busy = false;
  /** The haversack this start stopped (its end is not "ended"). */
  #stopping = 0;
  /** The module runs (false once switched off: an install under way then starts nothing; finding 5). */
  #wanted = true;
  /** Waiting for another start's install or start (finding 2). */
  #waiting = false;
  #watch: ReturnType<typeof setInterval> | undefined;
  constructor(o: KeeperOptions) { this.o = o; }
  /** This port's folder: the notes and haversack's job folder. */
  get portFolder(): string { return join(this.o.folder, String(this.o.port)); }
  get startedFile(): string { return join(this.portFolder, "started.json"); }
  get ownFile(): string { return join(this.portFolder, `start-${Deno.pid}.json`); }
  /** ITS OWN JOB FOLDER, in the computer's temporary space (piece 3d's critic, finding 4: the job folder also holds
   *  haversack's cache of the scans sent to it, up to 8 GB; not inside Albula's folder, where it would grow the folder and its
   *  backups). Its own name, so no other haversack shares it (the run's critic, finding 7). */
  get jobFolder(): string {
    const t = (Deno.env.get("TMPDIR") ?? (WIN ? Deno.env.get("TEMP") : undefined) ?? "/tmp").replace(/[\\/]+$/, "");
    return join(t, `albula-haversack-${this.o.port}`);
  }
  get lockFile(): string { return join(this.portFolder, "install.lock"); }
  get log(): string { return join(this.o.folder, "haversack.log"); }
  get envFolder(): string { return join(this.o.folder, this.o.release); }

  #read<T extends { port: number; state: string }>(file: string): T | undefined {
    try {
      const s = JSON.parse(Deno.readTextFileSync(file)) as T;
      return s?.port === this.o.port && typeof s.state === "string" ? s : undefined;
    } catch {
      return undefined;
    }
  }
  #write(file: string, v: Record<string, unknown>): void {
    try {
      Deno.mkdirSync(this.portFolder, { recursive: true });
      const tmp = `${file}.${Deno.pid}.tmp`;
      Deno.writeTextFileSync(tmp, JSON.stringify({ ...v, at: new Date().toISOString(), port: this.o.port }));
      Deno.renameSync(tmp, file);
    } catch { /* the status then says less */ }
  }
  readStarted(): Started | undefined { return this.#read<Started>(this.startedFile); }
  readOwn(): Own | undefined { return this.#read<Own>(this.ownFile); }
  /** This start's verdict: its own file, the only one it writes but for started.json when it starts haversack. */
  #own(state: Own["state"], why?: string, forPid?: number): void { this.#write(this.ownFile, { state, ...(why ? { why } : {}), pid: Deno.pid, ...(forPid ? { for: forPid } : {}) }); }
  /** started.json, written only by the start that installs and starts haversack. */
  #started(v: Omit<Started, "at" | "port" | "by">): void { this.#write(this.startedFile, { ...v, by: Deno.pid }); }

  /** The starts using the haversack Albula started (`haversack`, its process number; the one in started.json when not
   *  given): their own files say they use or started that one, and they still run. */
  users(haversack = this.readStarted()?.pid): number[] {
    const out: number[] = [];
    if (!haversack) return out;
    try {
      for (const e of Deno.readDirSync(this.portFolder)) {
        const m = /^start-(\d+)\.json$/.exec(e.name);
        if (!m) continue;
        const v = this.#read<Own>(join(this.portFolder, e.name));
        if (v && (v.state === "uses" || v.state === "starts") && v.for === haversack && alive(Number(m[1]))) out.push(Number(m[1]));
      }
    } catch { /* no folder: nobody */ }
    return out.sort((x, y) => x - y);
  }

  /** THE INSTALL LOCK (finding 2): one start at a time installs and starts haversack, and writes started.json; made with
   *  create-new, so two starts cannot both get it. A lock of a start no longer running is taken over. */
  #lock(): boolean {
    for (let i = 0; i < 2; i++) {
      try {
        Deno.mkdirSync(this.portFolder, { recursive: true });
        const f = Deno.openSync(this.lockFile, { write: true, createNew: true });
        f.writeSync(new TextEncoder().encode(String(Deno.pid)));
        f.close();
        return true;
      } catch (e) {
        if (!(e instanceof Deno.errors.AlreadyExists)) return false;
        let holder = 0;
        try { holder = Number(Deno.readTextFileSync(this.lockFile).trim()); } catch { /* unreadable */ }
        if (holder === Deno.pid) return true;
        if (holder && alive(holder)) return false;
        try { Deno.removeSync(this.lockFile); } catch { /* another took it over */ }
      }
    }
    return false;
  }
  #unlock(): void {
    try { if (Number(Deno.readTextFileSync(this.lockFile).trim()) === Deno.pid) Deno.removeSync(this.lockFile); } catch { /* none */ }
  }
  /** The lock is held by a running start other than this one. */
  #lockedByOther(): boolean {
    try { const h = Number(Deno.readTextFileSync(this.lockFile).trim()); return !!h && h !== Deno.pid && alive(h); } catch { return false; }
  }

  /** WATCHED WHILE IT MATTERS (findings 2 and 3), every 2 s, never keeping Albula alive: a start waiting for another's
   *  install uses the haversack once it answers (or looks again if that start gave up); a start using a haversack another
   *  started is told when it ends, and its next start (Restart now) starts one. */
  #watching(): void {
    if (this.#watch !== undefined) return;
    const w = setInterval(() => {
      if (this.#waiting) {
        const s = this.readStarted();
        if (s?.pid && (s.state === "running" || s.state === "starting") && isHaversack(s.pid) && !this.#lockedByOther()) {
          this.#waiting = false;
          if (this.#wanted) { this.#own("uses", undefined, s.pid); this.#mine = true; }
        } else if (!this.#lockedByOther()) {
          this.#waiting = false;
          if (this.#wanted) void this.ensure(true).then((said) => { if (said) console.log(said); });
        }
        return;
      }
      if (this.#mine && this.readOwn()?.state === "uses") {
        const f = this.readOwn()?.for;
        if (f && !isHaversack(f)) {
          this.#mine = false;
          this.#own("not-started", "The segmentation server (haversack) stopped: the Albula that started it stopped it. Restart now (Settings) starts it again.");
        }
      }
    }, 2000);
    this.#watch = w;
    Deno.unrefTimer(w);
  }

  /** What the server is shown for this start (haversack.ts haversackState reads the same two files the same way). */
  readState(): State | undefined {
    const own = this.readOwn();
    if (!own) return undefined;
    if (own.state === "uses" || own.state === "starts" || own.state === "waits") {
      const s = this.readStarted();
      return s ? { state: s.state, at: s.at, port: s.port, ...(s.why ? { why: s.why } : {}), ...(s.pid ? { pid: s.pid } : {}), users: this.users(s.pid) } : { state: "starting", at: own.at, port: own.port };
    }
    return { state: own.state, at: own.at, port: own.port, ...(own.why ? { why: own.why } : {}) };
  }

  /** The files of starts no longer running, and the old single notes (state-<port>.json, before 3d, every port's: finding
   *  7), removed. */
  #tidy(): void {
    try { for (const e of Deno.readDirSync(this.o.folder)) if (/^state-\d+\.json$/.test(e.name)) { try { Deno.removeSync(join(this.o.folder, e.name)); } catch { /* gone */ } } } catch { /* none */ }
    try {
      for (const e of Deno.readDirSync(this.portFolder)) {
        const m = /^start-(\d+)\.json$/.exec(e.name);
        if (m && Number(m[1]) !== Deno.pid && !alive(Number(m[1]))) { try { Deno.removeSync(join(this.portFolder, e.name)); } catch { /* gone */ } }
      }
    } catch { /* no folder yet */ }
  }

  /** At each start of the server: `on`, the module runs. Returns a line for the start's output ("" for nothing new). Never
   *  waits for an install or a start: those go on while Albula opens. */
  async ensure(on: boolean): Promise<string> {
    if (!on) {
      this.#wanted = false;
      this.#waiting = false;
      if (this.#busy && !this.#mine) { try { Deno.removeSync(this.ownFile); } catch { /* none */ } return "AI segmentations is switched off: the install under way finishes, and haversack is not started."; }
      if (!this.#mine) return "";
      this.release();
      return "AI segmentations is switched off: Albula no longer uses its haversack (stopped unless another Albula uses it).";
    }
    this.#wanted = true;
    // The haversack this start used has ended (finding 3): it is looked at again, as at a first start.
    const used = this.readOwn()?.for;
    if (this.#mine && used && !isHaversack(used)) this.#mine = false;
    if (this.#mine || this.#busy || this.#waiting) return "";
    this.#tidy();
    const p = this.o.port;
    if (p === this.o.albulaPort) {
      const why = `The segmentation server (haversack) was not started: Albula itself uses its port, ${p}. Start Albula on another port (the Dock's Albula uses 8792).`;
      this.#own("not-started", why);
      return why;
    }
    if (WIN) return "On Windows, Albula does not start haversack yet: the AI segmentations module gives the line that starts it.";
    const now = await answers(p);
    if (now === "haversack") {
      const s = this.readStarted();
      if (s?.pid && isHaversack(s.pid) && (s.state === "running" || s.state === "starting")) {
        this.#own("uses", undefined, s.pid);
        this.#mine = true;
        this.#watching();
        return `haversack, started by Albula, is running on port ${p}: used, and stopped by the last Albula using it.`;
      }
      this.#own("theirs");
      return `haversack is running on port ${p}: used as it is, never stopped by Albula.`;
    }
    if (now === "other") {
      const why = `The segmentation server (haversack) was not started: another program answers on its port, ${p}.`;
      this.#own("not-started", why);
      return why;
    }
    // Another start installs or starts it: this one waits, and uses it once it answers (finding 2).
    if (!this.#lock()) {
      this.#own("waits");
      this.#waiting = true;
      this.#watching();
      return `haversack is being installed or started by another Albula on port ${p}: this one uses it once it answers.`;
    }
    this.#busy = true;
    this.#own("starts");
    void this.#installAndStart().catch((e) => {
      this.#started({ state: "ended", why: `The segmentation server (haversack) could not be started: ${(e as Error).message}` });
    }).finally(() => { this.#busy = false; this.#unlock(); });
    return `haversack was not running: starting it on port ${p} (installed first if needed; its output: ${this.log}).`;
  }

  /** Albula stops (or the module is switched off): this start lets go (its own file removed); if it used the haversack
   *  Albula started and was the last to, it stops it. */
  release(): void {
    const mine = this.#mine;
    this.#mine = false;
    this.#waiting = false;
    try { Deno.removeSync(this.ownFile); } catch { /* none */ }
    this.#unlock();
    if (!mine) return;
    const s = this.readStarted();
    if (!s?.pid || this.users(s.pid).length) return;
    if (isHaversack(s.pid)) { this.#stopping = s.pid; try { Deno.kill(s.pid, "SIGINT"); } catch { /* already gone */ } }
  }

  /** Installed already, the release asked, and it runs (a Python it was made with removed: installed again). */
  async installed(): Promise<boolean> {
    try {
      const receipt = JSON.parse(await Deno.readTextFile(join(this.envFolder, "albula-install.json"))) as { spec?: string };
      if (receipt.spec !== this.o.spec) return false;
      const o = await new Deno.Command(join(this.envFolder, "bin", "haversack"), { args: ["--version"], stdout: "piped", stderr: "null", clearEnv: true, env: childEnv(Deno.env.toObject(), "") }).output();
      return o.success && new TextDecoder().decode(o.stdout).includes(this.o.release);
    } catch {
      return false;
    }
  }

  async #say(text: string): Promise<void> {
    await Deno.writeTextFile(this.log, text, { append: true, mode: 0o600 }).catch(() => {});
  }

  async #installAndStart(): Promise<void> {
    await Deno.mkdir(this.o.folder, { recursive: true });
    // haversack prints its password at its start: the log is this user's only. One log of earlier starts is kept (finding 12).
    const st = await Deno.stat(this.log).catch(() => null);
    if (st && st.size > 2_000_000) await Deno.rename(this.log, join(this.o.folder, "haversack.previous.log")).catch(() => {});
    await this.#say("");
    await Deno.chmod(this.log, 0o600).catch(() => {});
    if (!(await this.installed())) {
      const uv = await findUv(this.o.home);
      if (!uv) {
        this.#own("not-started", "The segmentation server (haversack) could not be installed: uv, the program that installs it, is not on this computer. It installs from astral.sh/uv; Albula then installs haversack by itself.");
        return;
      }
      if (Deno.build.os === "darwin" && !this.o.developerTools) {
        this.#own("not-started", "The segmentation server (haversack) could not be installed: this Mac needs Apple's command line developer tools for it, once. The Mac installs them from Terminal: xcode-select --install.");
        return;
      }
      this.#started({ state: "installing" });
      const env = childEnv(Deno.env.toObject(), uv.replace(/\/uv$/, ""));
      const fresh = `${this.envFolder}.new`;
      await Deno.remove(fresh, { recursive: true }).catch(() => {});
      let said = "";
      const run = async (args: string[]) => {
        await this.#say(`\n[Albula ${new Date().toISOString()}] uv ${args.join(" ")}\n`);
        const o = await new Deno.Command(uv, { args, stdout: "piped", stderr: "piped", stdin: "null", clearEnv: true, env }).output();
        const text = new TextDecoder().decode(o.stdout) + new TextDecoder().decode(o.stderr);
        said += text;
        await this.#say(text);
        return o;
      };
      // Python 3.12 (haversack's), uv's own copy (a Python of another program's, updated by it, would break the environment).
      let o = await run(["venv", "--relocatable", "--managed-python", "--python", "3.12", fresh]);
      if (o.success) o = await run(["pip", "install", "--python", join(fresh, "bin", "python"), this.o.spec]);
      if (!o.success) {
        await Deno.remove(fresh, { recursive: true }).catch(() => {});
        this.#started({ state: "ended", why: wordsFor(said.slice(-4000), o.code, this.o.port, true) });
        return;
      }
      await Deno.writeTextFile(join(fresh, "albula-install.json"), JSON.stringify({ release: this.o.release, spec: this.o.spec, at: new Date().toISOString() }));
      await Deno.remove(this.envFolder, { recursive: true }).catch(() => {});
      await Deno.rename(fresh, this.envFolder);
      // Other releases' environments (an earlier one Albula was tested with) are removed: one is kept.
      for await (const e of Deno.readDir(this.o.folder)) {
        if (e.isDirectory && /^\d+\.\d+\.\d+/.test(e.name) && e.name !== this.o.release) await Deno.remove(join(this.o.folder, e.name), { recursive: true }).catch(() => {});
      }
    }
    // Switched off while installing (finding 5): installed, not started.
    if (!this.#wanted) { this.#started({ state: "ended", why: "AI segmentations was switched off while haversack was installed: it was not started." }); return; }
    // Something else may have answered on the port while installing: looked at again, as at a start.
    if ((await answers(this.o.port)) !== "none") { this.#busy = false; this.#unlock(); console.log(await this.ensure(true)); return; }
    // Its own job folder (the run's critic, finding 7).
    const args = [...this.o.serveArgs, "--workdir", this.jobFolder];
    await Deno.mkdir(this.jobFolder, { recursive: true });
    // Python's -I: nothing of the person's own Python, nor of the file's folder, is loaded with it.
    // Without the file, haversack's own command: its own networks still run (the critic of 2026-12-22, finding 5).
    const file = this.o.startFile && await Deno.stat(this.o.startFile).then((x) => x.isFile, () => false) ? this.o.startFile : undefined;
    if (this.o.startFile && !file) await this.#say(`\n[Albula] ${this.o.startFile} is not there: haversack is started without it.\n`);
    const start = file ? [join(this.envFolder, "bin", "python"), "-I", file] : [join(this.envFolder, "bin", "haversack")];
    await this.#say(`\n[Albula ${new Date().toISOString()}] haversack ${args.join(" ")}\n`);
    const child = new Deno.Command("/bin/sh", {
      // haversack's output to the log by the shell, so it never depends on this start (a start gone leaves it writing).
      args: ["-c", 'exec "$0" "$@" >>"$ALBULA_HAVERSACK_LOG" 2>&1 </dev/null', ...start, ...args],
      clearEnv: true, env: { ...childEnv(Deno.env.toObject(), ""), ALBULA_HAVERSACK_LOG: this.log },
      stdin: "null", stdout: "null", stderr: "null",
    }).spawn();
    this.#started({ state: "starting", pid: child.pid });
    this.#own("starts", undefined, child.pid);
    this.#mine = true;
    let ended = false;
    void child.status.then(async ({ code }) => {
      ended = true;
      const s = this.readStarted();
      if (s?.pid !== child.pid || this.#stopping === child.pid) return;
      this.#mine = false;
      let tail = "";
      try { tail = (await Deno.readTextFile(this.log)).slice(-4000); } catch { /* none */ }
      this.#started({ state: "ended", pid: child.pid, why: wordsFor(tail, code, this.o.port, false) });
    });
    const until = Date.now() + (this.o.answerWithin ?? 600) * 1000;
    while (!ended && Date.now() < until) {
      try {
        const r = await fetch(`http://127.0.0.1:${this.o.port}/v1/health`, { signal: AbortSignal.timeout(2000) });
        const j = await r.json().catch(() => ({})) as { name?: unknown };
        if (j.name === "haversack") {
          const s = this.readStarted();
          if (s?.pid === child.pid && s.state === "starting") this.#started({ state: "running", pid: child.pid });
          return;
        }
      } catch { /* not yet */ }
      await new Promise((r) => setTimeout(r, 1000));
    }
  }
}
