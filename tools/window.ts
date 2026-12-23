// ALBULA IN A WINDOW OF ITS OWN (Albula version 2, 2026-11-21; Ron, on the start opening a tab in Chrome "in a different
// desktop. Inconvenient", then "Own window"): the start (build.ts --serve) opens Albula in its own window, on the desktop
// the person is on, as the frozen app does. The window itself is window/open.ts (shared with the Dock app, tools/app.ts,
// since 2026-11-22).
//
//   deno run -A --unstable-ffi tools/window.ts --start <the start page, start.html in Albula's settings folder>
//
// THE KEY IS NOT ON A COMMAND LINE (core/server/door.ts: the start page carries it): this reads the start page and opens
// the address in it. Closing the window ends this program; build.ts then stops the server, as quitting the frozen app does.
// THE WINDOW'S SIZE AND PLACE are remembered per display, as version 1 remembered them (window/window-frame.ts), in
// run/window-frame in version 2's folder (outside git; nothing of the person's settings).

import { addressIn, openAlbulaWindow } from "./window/open.ts";

const arg = (n: string) => { const i = Deno.args.indexOf(n); return i >= 0 ? Deno.args[i + 1] : undefined; };
const start = arg("--start");
if (!start) { console.error("Give the start page: --start <start.html>."); Deno.exit(2); }
const url = addressIn(await Deno.readTextFile(start).catch(() => ""));
if (!url) { console.error("The start page holds no address of this computer's Albula."); Deno.exit(2); }

const top = decodeURIComponent(new URL("..", import.meta.url).pathname).replace(/\/$/, "");
await openAlbulaWindow(url, `${top}/run/window-frame`, start);
