// ALBULA'S WINDOW, opened in the process that calls this (Albula version 2; moved here from tools/window.ts on 2026-11-22 so
// that the Dock app, tools/app.ts, opens the same window in its own process, and the Dock and the menu bar say "Albula",
// not "deno"; Ron, 2026-11-22: "a dock based way to launch v2. Like v1 had and call it albula, not deno"). Version 1's
// desktop/main.ts is the reference. What the window does is unchanged from tools/window.ts as it was on 2026-11-21: a
// WKWebView (jsr:@webview/webview, the version build-lib.ts pins), version 1's Mac menus, kept drawing when covered, its
// size and place remembered per display in `frameFile`.
//
// It returns when the window is closed (or Quit chosen). While it is open the program's own event loop does not run (the
// window's loop does), so a caller must not depend on its own timers or pipes until it returns.

import { chooseFrame, readWindowFrames, recordFrame } from "./window-frame.ts";
import { attachedDisplays, installMacMenu, keepPageVisibleOffScreen, placeWindowTopLeft, windowFrameNow } from "./macmenu.ts";
import { dropAll, fileClose, fileOpen, fileWrite, type PanelSpec, savePanel } from "./save-panel.ts";

/** Opens Albula at `url` (this computer's server) and returns when its window is closed. `startPage`: the start page it
 *  came from (start.html in Albula's settings folder), read again whenever the manual is opened (after "Restart now" it
 *  holds the new key). */
export async function openAlbulaWindow(url: string, frameFile: string, startPage?: string): Promise<void> {
  // THE SERVER ANSWERS FIRST (Ron's screen, 2026-11-22: the Dock app's window stayed white): the server writes the start
  // page before it listens (albula/server.ts, startKey before Deno.serve), and a window that loads before then stays blank.
  // Up to 30 seconds; then the window opens anyway.
  const { hostname, port } = new URL(url);
  for (let i = 0; i < 300; i++) {
    try { (await Deno.connect({ hostname, port: Number(port) })).close(); break; } catch { await new Promise((r) => setTimeout(r, 100)); }
  }
  const mac = Deno.build.os === "darwin";
  // Named in full here, not through WEBVIEW, so that a compiled program (the Dock app) carries it; make-app.ts and
  // build.test.ts check that it is the version WEBVIEW pins.
  const { Webview, SizeHint } = await import("jsr:@webview/webview@0.9.0");
  const chosen = mac ? chooseFrame(readWindowFrames(frameFile), attachedDisplays()) : null;
  // INSPECTABLE (Ron, 2026-12-12, the to-do review's question 12: "ten minutes with you at the Web Inspector"): the
  // window library's debug switch, so Safari's Develop menu (and a right-click, Inspect Element) reaches Albula's page.
  // Local only; nothing else changes.
  const w = new Webview(true, { width: chosen?.w ?? 1440, height: chosen?.h ?? 900, hint: SizeHint.NONE });
  w.title = "Albula";
  if (mac && chosen) placeWindowTopLeft(w.unsafeWindowHandle, chosen.x, chosen.y);
  // A covered window keeps drawing (version 1: a hidden page stopped, and the views came back empty).
  if (mac) keepPageVisibleOffScreen(w.unsafeWindowHandle);
  w.bind("albulaRememberWindow", () => {
    try {
      const f = mac ? windowFrameNow(w.unsafeWindowHandle) : null;
      if (f) recordFrame(frameFile, f);
      return f ? "saved" : "not on screen";
    } catch (e) {
      return `not saved: ${(e as Error).message}`;
    }
  });
  // The page says its frame when it is resized, and every 5 seconds (a move has no event in the page).
  w.init(`(() => { let t; const say = () => { clearTimeout(t); t = setTimeout(() => globalThis.albulaRememberWindow?.(), 500); };
    addEventListener("resize", say); setInterval(() => globalThis.albulaRememberWindow?.(), 5000); })();`);
  // LINKS (version 1's, desktop/main.ts:271-300 at the branch v1: a bare WKWebView ignores a new window and a link's
  // _blank; lost in version 2 until 2026-11-23, MANUAL.md): a link to a web site, clicked or opened, goes to the person's
  // browser; Albula's own manual goes there too, through the start link (Ron, 2026-11-23, 03:23: "Hand the browser the
  // key"): the window's own address carries the door and the key, never shown. Anything else of Albula's stays here.
  const browser = (target: string) => {
    const [cmd, ...args] = Deno.build.os === "windows" ? ["rundll32", "url.dll,FileProtocolHandler", target] : mac ? ["/usr/bin/open", target] : ["xdg-open", target];
    try { new Deno.Command(cmd, { args, stdin: "null", stdout: "null", stderr: "null" }).spawn(); } catch { /* no browser to hand it to */ }
  };
  w.bind("albulaOpenExternal", (href: string) => {
    if (typeof href !== "string" || !/^https?:\/\/[^\s]+$/i.test(href)) return "refused";
    browser(href);
    return "opened";
  });
  // THE KEY NEVER ON A COMMAND LINE (core/server/door.ts startKey; the manual's critic 2026-11-23, finding 1: it was handed
  // to `open` in the address, where other users of this Mac can read a program's arguments): the start page is read again
  // (this start's current key: after "Restart now" the window's first address is refused, finding 3), and a page that goes
  // on to the manual through the start link is written beside it, readable by this user only; `open` gets that file.
  w.bind("albulaOpenManual", (page: string) => {
    if (typeof page !== "string" || !/^manual\/[a-z0-9-]+\.html$/.test(page) || !startPage) return "refused";
    const now = addressIn((() => { try { return Deno.readTextFileSync(startPage); } catch { return ""; } })());
    if (!now || new URL(now).port !== new URL(url).port) return "no start page";
    const start = new URL(now);
    const key = start.searchParams.get("key");
    if (!key) return "no key";
    const at = new URL(page, start);
    at.search = new URLSearchParams({ key }).toString();
    const file = startPage.replace(/[^/\\]+$/, "manual-start.html");
    try {
      try { Deno.removeSync(file); } catch { /* none */ }
      Deno.writeTextFileSync(file, `<!doctype html><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=${at.href.replace(/"/g, "%22")}"><title>Albula manual</title><p>Opening the manual…</p>\n`, { createNew: true, mode: 0o600 });
    } catch { return "not written"; }
    browser(file);
    return "opened";
  });
  w.init(`(() => {
    const own = (u) => u.origin === location.origin;
    const manual = (u) => { const m = /\/(manual\/[a-z0-9-]+\.html)$/.exec(u.pathname); return own(u) && m ? m[1] : null; };
    const go = (href) => {
      let u; try { u = new URL(href, location.href); } catch { return false; }
      const m = manual(u);
      if (m) { globalThis.albulaOpenManual?.(m); return true; }
      if (!own(u) && /^https?:$/.test(u.protocol)) { globalThis.albulaOpenExternal?.(u.href); return true; }
      return false;
    };
    const open0 = window.open;
    window.open = (href, ...rest) => (href && go(String(href))) ? null : open0.call(window, href, ...rest);
    addEventListener("click", (e) => {
      const a = e.target && e.target.closest && e.target.closest("a[href]");
      if (!a) return;
      let u; try { u = new URL(a.getAttribute("href"), location.href); } catch { return; }
      // Handled here once: the page's own listeners on the link would open it again (finding 2: two or three tabs).
      if ((a.target === "_blank" || !own(u)) && go(u.href)) { e.preventDefault(); e.stopPropagation(); }
    }, true);
  })();`);
  // THE SYSTEM'S OWN SAVE PANEL, AND THE FILE WRITTEN WHERE THE PERSON CHOSE (step 6 piece 5e; save-panel.ts; Ron,
  // 2026-11-24: "like any program on the machine"). macOS only for now: elsewhere the bindings are not made and the page
  // keeps its own Save as… window, writing in Downloads. The window writes only where a token from the panel names.
  if (mac) {
    const downloads = `${Deno.env.get("HOME") ?? ""}/Downloads`;
    w.bind("albulaSavePanel", (spec: PanelSpec) => savePanel(spec, downloads));
    w.bind("albulaFileOpen", (token: string) => fileOpen(token));
    w.bind("albulaFileWrite", (token: string, b64: string) => fileWrite(token, b64));
    w.bind("albulaFileClose", (token: string, keep: boolean) => fileClose(token, keep === true));
    // A page that starts (a reload, Restart now) has no file being written: any part file left open is removed (the 5e
    // critic, finding 8).
    w.bind("albulaFileDropAll", () => { dropAll(); return "dropped"; });
    w.init(`setTimeout(() => globalThis.albulaFileDropAll?.(), 0);`);
  }
  // The menus' Settings… opens Albula's Settings, as ⌘, does in the page (core/frame/settings-window.ts); Help opens the
  // manual's contents in the person's browser (2026-11-23, MANUAL.md; version 1's Help menu opened its documentation), each
  // module's short Help staying at the foot of its panel.
  installMacMenu("Albula",
    () => w.eval(`globalThis.albulaOpenManual("manual/index.html")`),
    () => w.eval("location.reload()"),
    () => w.eval(`document.dispatchEvent(new KeyboardEvent("keydown", { key: ",", metaKey: true, ctrlKey: false, bubbles: true }))`));
  w.navigate(url);
  w.run();
  // A file still being written when the window closed: its part file removed.
  dropAll();
}

/** The address in a start page (start.html in Albula's settings folder; the key is in it, never on a command line), or
 *  undefined when it holds none of this computer's. */
export function addressIn(page: string): string | undefined {
  const url = /url=([^"]+)"/.exec(page)?.[1];
  return url && /^http:\/\/127\.0\.0\.1:\d+\//.test(url) ? url : undefined;
}
