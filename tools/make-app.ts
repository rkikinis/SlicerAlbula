// MAKES run/Albula.app, ALBULA IN THE DOCK (Albula version 2, 2026-11-22; Ron: "Also I would like a dock based way to launch
// v2. Like v1 had and call it albula, not deno"). Version 1's desktop/make-app.ts (at the branch v1) is the reference: a
// compiled program in an app bundle, its Info.plist, the logo as its icon, the window library inside it, the attributes
// cleared and the bundle signed for this Mac. What version 1 also did and this does not: the gallery, the sharing helper
// and the disk image (version 2 is started from its folder; the app is not given to others).
//
//   deno run -A tools/make-app.ts
//
// The app (tools/app.ts) starts version 2 from the folder it is in, so it stays in run/ and moves with the folder. Make it
// again after tools/app.ts or tools/window/ change; a change to Albula's code needs nothing (each start builds it).
// It writes only run/Albula.app and run/make-app/ (both outside git), and never touches an installed app.

import { dockAppSourcesHash, WEBVIEW } from "./build-lib.ts";

if (Deno.build.os !== "darwin") { console.error("The Dock app is the Mac's; on Windows and Linux Albula starts with: deno run -A tools/build.ts --serve"); Deno.exit(2); }
const top = decodeURIComponent(new URL("..", import.meta.url).pathname).replace(/\/$/, "");
const work = `${top}/run/make-app`;
const app = `${top}/run/Albula.app`;

async function run(cmd: string, args: string[], quiet = false): Promise<void> {
  const o = await new Deno.Command(cmd, { args, stdout: quiet ? "null" : "inherit", stderr: "inherit" }).output();
  if (!o.success) { console.error(`FAILED: ${cmd} ${args.join(" ")}`); Deno.exit(1); }
}

// Deno at the pinned version (the compiled program is this Deno).
const wanted = (await Deno.readTextFile(`${top}/code/SlicerLive/DENO_VERSION`)).trim();
if (Deno.version.deno !== wanted) { console.error(`The app needs Deno ${wanted} (code/SlicerLive/DENO_VERSION); this is ${Deno.version.deno}.`); Deno.exit(1); }

// The window library is named in full in window/open.ts (a compiled program carries only what is named); it must be the
// pinned one (build.test.ts checks the same).
if (!(await Deno.readTextFile(`${top}/tools/window/open.ts`)).includes(`import("${WEBVIEW}")`)) { console.error(`tools/window/open.ts does not import ${WEBVIEW}, the pinned window library.`); Deno.exit(1); }

await Deno.mkdir(work, { recursive: true });
console.log("compiling the app's program…");
await run(Deno.execPath(), ["compile", "-A", "--unstable-ffi", "--no-check", "-o", `${work}/Albula`, `${top}/tools/app.ts`]);

// THE WINDOW LIBRARY, the release the pin names, from Deno's cache of it (where every window and WebKit check of version 2
// fetched it), so the app does not download it at a start (version 1's lesson: make-app.ts, "a thin app … can least afford
// a network dependency at launch").
const version = /@([\d.]+)$/.exec(WEBVIEW)?.[1];
const dylib = `libwebview.${Deno.build.arch}.dylib`;
const wantUrl = `https://github.com/webview/webview_deno/releases/download/${version}/${dylib}`;
const cache = `${Deno.env.get("HOME")}/Library/Caches/deno/plug/https/github.com`;
let lib: string | undefined;
for (const e of (await Deno.stat(cache).catch(() => null)) ? [...Deno.readDirSync(cache)] : []) {
  if (!e.name.endsWith(".metadata.json")) continue;
  const meta = JSON.parse(await Deno.readTextFile(`${cache}/${e.name}`).catch(() => "{}")) as { url?: string };
  if (meta.url === wantUrl) lib = `${cache}/${e.name.replace(/\.metadata\.json$/, ".dylib")}`;
}
if (!lib || !(await Deno.stat(lib).catch(() => null))) {
  console.error(`The window library ${wantUrl} is not in Deno's cache (${cache}); open Albula's window once with tools/build.ts --serve, then make the app again.`);
  Deno.exit(1);
}
// Its checksum, as version 1 checked the release it shipped (desktop/versions.ts at the branch v1, checked 2026-09-28
// against the release's own download; critic 2026-11-22, finding 10).
const SHA256: Record<string, string> = { "0.9.0/libwebview.aarch64.dylib": "1bd58e657fb0a3d1e57b365720cb9c1a1b5cc46749f3c7edd4e06a815f6aa875", "0.9.0/libwebview.x86_64.dylib": "2e2fd6f7654bcddd963fca632c152fe4d41bbc9327100ebe4b8251c379180b41" };
const sum = [...new Uint8Array(await crypto.subtle.digest("SHA-256", await Deno.readFile(lib)))].map((b) => b.toString(16).padStart(2, "0")).join("");
if (SHA256[`${version}/${dylib}`] !== sum) { console.error(`The window library in Deno's cache (${lib}) is not the release's file (sha256 ${sum}${SHA256[`${version}/${dylib}`] ? `, expected ${SHA256[`${version}/${dylib}`]}` : "; no checksum recorded for this release"}).`); Deno.exit(1); }

// THE OLD BUNDLE GOES FIRST, and its removal failing is noticed (version 1's lesson: built on top of an old bundle, the
// program kept the old file's attributes and the signature did not take).
await Deno.remove(app, { recursive: true }).catch(() => {});
if (await Deno.stat(app).catch(() => null)) { console.error(`${app} could not be removed; the app is not made on top of it.`); Deno.exit(1); }
const contents = `${app}/Contents`;
await Deno.mkdir(`${contents}/MacOS`, { recursive: true });
await Deno.mkdir(`${contents}/Resources/lib`, { recursive: true });
await Deno.copyFile(`${work}/Albula`, `${contents}/MacOS/Albula`);
await Deno.chmod(`${contents}/MacOS/Albula`, 0o755);
await Deno.copyFile(lib, `${contents}/Resources/lib/${dylib}`);
// What it was made from (build.test.ts says when the code has changed since).
await Deno.writeTextFile(`${contents}/Resources/made-from.txt`, `${await dockAppSourcesHash(`${top}/tools`)}\n`);
await Deno.writeTextFile(`${contents}/Info.plist`, `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>CFBundleExecutable</key><string>Albula</string>
  <key>CFBundleIdentifier</key><string>org.slicer.Albula</string>
  <key>CFBundleName</key><string>Albula</string>
  <key>CFBundleDisplayName</key><string>Albula</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>2</string>
  <key>CFBundleVersion</key><string>2</string>
  <key>CFBundleIconFile</key><string>Albula</string>
  <key>NSHighResolutionCapable</key><true/>
  <key>LSMinimumSystemVersion</key><string>26.0</string>
  <key>LSApplicationCategoryType</key><string>public.app-category.medical</string>
</dict></plist>
`);

// THE ICON: Ron's Albula logo (code/SlicerLive/docs/albula-logo.png, the one version 1's app used; already a 1024-pixel
// square), at every size the Mac asks for.
console.log("making the icon…");
const iconset = `${work}/Albula.iconset`;
await Deno.remove(iconset, { recursive: true }).catch(() => {});
await Deno.mkdir(iconset, { recursive: true });
const logo = `${top}/code/SlicerLive/docs/albula-logo.png`;
for (const [size, name] of [[16, "16x16"], [32, "16x16@2x"], [32, "32x32"], [64, "32x32@2x"], [128, "128x128"], [256, "128x128@2x"],
  [256, "256x256"], [512, "256x256@2x"], [512, "512x512"], [1024, "512x512@2x"]] as [number, string][]) {
  await run("sips", ["-z", String(size), String(size), logo, "--out", `${iconset}/icon_${name}.png`], true);
}
await run("iconutil", ["-c", "icns", iconset, "-o", `${contents}/Resources/Albula.icns`]);

// Signed for this Mac (ad hoc), after the attributes copying adds are cleared (codesign refuses them).
await run("xattr", ["-cr", app]);
await run("codesign", ["--force", "--deep", "-s", "-", app]);
console.log(`made ${app}\nDrag it to the Dock once; a click there starts Albula. Closing its window stops it.`);
