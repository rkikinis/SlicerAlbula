// ALBULA IN THE DOCK (Albula version 2, 2026-11-22; Ron: "Also I would like a dock based way to launch v2. Like v1 had and
// call it albula, not deno"). The program inside run/Albula.app (Contents/MacOS/Albula), compiled by tools/make-app.ts, as
// version 1's desktop/make-app.ts compiled its app. A click in the Dock starts Albula as `deno run -A tools/build.ts
// --serve` starts it (built, in the Mac's sandbox, a new key), and the window opens IN THIS PROCESS, so the Dock and the
// menu bar say "Albula" with its logo (version 1's: the window and the server were one program; here the server stays
// build.ts's child, in its sandbox, and only the window is the app's). Closing the window stops Albula.
//
// NOTHING BREAKS WHEN THE FOLDER MOVES (Ron, 2026-11-21): the app finds version 2's folder from where it is itself
// (<folder>/run/Albula.app), never from a path written into it. The Dock keeps the app by reference and follows a move.
//
// WHAT IT NEEDS: Deno at the version code/SlicerLive/DENO_VERSION names (build.ts checks it), found where Homebrew or Deno's
// installer put it; a Dock start has no shell's PATH. What the start says goes to run/albula.log, readable by this user only
// (it holds the start's link with its key, as the Terminal does; critic 2026-11-22, qa/2026-11-22-dock-app.md, finding 2);
// the one before is kept as run/albula.previous.log. When Albula does not start, a dialog says why, with the end of the log.

import { addressIn, openAlbulaWindow } from "./window/open.ts";
import { fileUrl } from "./build-lib.ts";

const dirname = (p: string) => p.replace(/\/[^/]*$/, "");
// <folder>/run/Albula.app/Contents/MacOS/Albula
const app = dirname(dirname(dirname(Deno.execPath())));
const top = dirname(dirname(app));
const log = `${top}/run/albula.log`;

/** A DIALOG THAT SHOWS BEFORE THE WINDOW (finding 1: AppKit is not loaded until the window library is, so an alert drawn
 *  from here showed nothing): the Mac's own, through osascript, the text passed as arguments, not as script. */
function stop(title: string, why: string): never {
  new Deno.Command("/usr/bin/osascript", {
    args: ["-e", "on run argv", "-e", 'display alert (item 1 of argv) message (item 2 of argv) as critical', "-e", "end run", title, why],
    stdout: "null", stderr: "null",
  }).outputSync();
  Deno.exit(1);
}

const hasTools = (() => { try { return Deno.statSync(`${top}/tools/build.ts`).isFile; } catch { return false; } })();
if (!/\.app$/.test(app) || !hasTools) {
  stop("Albula cannot start", `Albula.app has to stay in the "run" folder of Albula's folder (with "tools" and "code" beside it). It is at ${app}.`);
}

const home = Deno.env.get("HOME") ?? "";
const candidates = [Deno.env.get("ALBULA_DENO"), "/opt/homebrew/bin/deno", "/usr/local/bin/deno", `${home}/.deno/bin/deno`].filter((x): x is string => !!x);
let deno: string | undefined;
for (const c of candidates) if ((await Deno.stat(c).catch(() => null))?.isFile) { deno = c; break; }
if (!deno) stop("Albula cannot start", `Deno is not installed where Albula looks for it (${candidates.join(", ")}).`);

// THE PORT: 8792, the one Albula's start has used on this Mac since 8790 was taken (2026-11-13, Mike's haversack; .claude/
// launch.json; Ron's start of 2026-11-22). The page keeps some choices per address (the layout, the panels), so the port
// stays the same from start to start; when it is taken, that is said rather than another one chosen. `--port N` changes it.
const portArg = Deno.args.indexOf("--port");
const port = portArg >= 0 ? Number(Deno.args[portArg + 1]) : 8792;
if (!Number.isInteger(port) || port < 1024 || port > 65535) stop("Albula cannot start", `"${Deno.args[portArg + 1]}" is not a port.`);
try { Deno.listen({ hostname: "127.0.0.1", port }).close(); } catch {
  stop("Albula cannot start", `Port ${port} on this Mac is taken: Albula may already be running (its window may be on another desktop, or it is still stopping), or another program uses it.`);
}

// The log: the one before kept, this one made readable by this user only before anything is written into it.
await Deno.rename(log, `${top}/run/albula.previous.log`).catch(() => {});
await Deno.writeTextFile(log, "", { mode: 0o600 });
await Deno.chmod(log, 0o600);

// THE START, DETACHED (the shell puts it in the background and ends), and told this program's process: the start watches
// it and stops the server when it is gone, however this program ended (the window closed, Quit, a failure). In a first try,
// with the start a child of this program, the server was left running when this program failed (seen 2026-11-22; the
// critic found that Deno does not kill its children, so the cause there is not known). Its output goes into the log, not
// through this program, whose own loop stops while the window is open.
const started = Date.now();
const sh = await new Deno.Command("/bin/sh", {
  args: ["-c", '"$0" run -A "$1" --serve --port "$3" --window-for "$4" >>"$2" 2>&1 </dev/null & echo $!', deno, `${top}/tools/build.ts`, log, String(port), String(Deno.pid)],
  cwd: top,
  env: { PATH: `${dirname(deno)}:/usr/bin:/bin:/usr/sbin:/sbin` },
  stdin: "null", stdout: "piped", stderr: "null",
}).output();
const startPid = Number(new TextDecoder().decode(sh.stdout).trim());
if (!Number.isInteger(startPid) || startPid <= 1) stop("Albula cannot start", "The start could not be launched.");
const alive = () => { try { Deno.kill(startPid, "SIGCONT"); return true; } catch { return false; } };
const end = () => { try { Deno.kill(startPid, "SIGTERM"); } catch { /* already stopped */ } };

// Waits for the start page the start names (built and served: seconds, longer after a change to the code). The log's
// lines are said without the key.
const tail = async () => (await Deno.readTextFile(log).catch(() => "")).trim().split("\n").slice(-12).join("\n").replace(/key=[^\s"]+/g, "key=…");
let url: string | undefined;
let startPageFile: string | undefined;
for (let i = 0; i < 1800 && !url; i++) { // up to three minutes
  const text = await Deno.readTextFile(log).catch(() => "");
  const m = /^ALBULA START PAGE: (.+)$/m.exec(text);
  if (m) {
    const st = await Deno.stat(m[1]).catch(() => null);
    const found = st?.mtime && st.mtime.getTime() >= started - 1000 ? addressIn(await Deno.readTextFile(m[1]).catch(() => "")) : undefined;
    // Only this start's server (finding 7: another start with the same settings could have written its own address).
    if (found && new URL(found).port === String(port)) { url = found; startPageFile = m[1]; }
  }
  if (!url && (!alive() || /^ALBULA START PAGE NOT WRITTEN/m.test(text))) { end(); stop("Albula did not start", `${await tail()}\n\n(All of it: ${log})`); }
  if (!url) await new Promise((r) => setTimeout(r, 100));
}
if (!url) { end(); stop("Albula did not start in three minutes", `${await tail()}\n\n(All of it: ${log})`); }

// The window library from inside the app (Contents/Resources/lib, put there by make-app.ts), not downloaded at a start;
// the address made part by part, so a folder named with "#" or "?" stays a folder (finding 3).
Deno.env.set("PLUGIN_URL", `${fileUrl(`${app}/Contents/Resources/lib`)}/`);
try {
  await openAlbulaWindow(url, `${top}/run/window-frame`, startPageFile);
} catch (e) {
  end();
  stop("Albula's window could not open", String((e as Error)?.message ?? e));
}

// The window was closed: Albula stops, as quitting the frozen app does.
end();
for (let i = 0; i < 100 && alive(); i++) await new Promise((r) => setTimeout(r, 100));
Deno.exit(0);
