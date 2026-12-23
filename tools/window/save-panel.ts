// THE SYSTEM'S OWN SAVE PANEL, AND THE FILE WRITTEN WHERE THE PERSON CHOSE (Albula version 2, step 6 piece 5e; STEP-6.md
// "Piece 5e, the design"; Ron, 2026-11-24, 07:09: "Why couldn't we just pop up a finder window and let the user decide?
// ... at runtime it is a standalone program like any program on the machine"; Preview's Export panel the template, "of
// course with our defaults"; the mockup mockups/save-segmentation-panel-2026-11-24.html, "build as drawn").
//
// The window is the app itself and is outside the server's sandbox (tools/server-limits.ts holds the server only), so it
// shows the panel and writes the file, as any program does; the server's limits do not change. The page calls the three
// bindings open.ts makes of these functions:
//   savePanel(spec)        the panel: the name, the folders, then Format, the format's own option under it and a line on
//                          what goes in (Preview's Export: PNG and its Alpha). Answers a TOKEN for the file chosen.
//   fileOpen(token)        a hidden part file beside it, `.albula-<name>.part`, made new.
//   fileWrite(token, b64)  a piece of the file (the page reads the server's answer piece by piece).
//   fileClose(token, keep) kept: renamed to the name chosen (the panel asked before replacing a file there); not kept
//                          (Cancel, a failure): the part file removed, nothing left behind.
// The window writes only where a token names, as the server reads only folders the person chose (desktop/choose-folder.ts):
// a page cannot make it write anywhere else. Everything here is synchronous: while the window is open the program's own
// event loop does not run (open.ts), the page drives.
//
// macOS only for now (AppKit, through the Objective-C bridge the menus use, macmenu.ts). Windows and Linux have their own
// standard panels (IFileSaveDialog; GTK's file chooser), not yet reached: there the binding is not made and the page keeps
// piece 5d's Save as… window, writing in Downloads (CROSS-PLATFORM-2026-11-20.md).

/** One format in the panel's list. `ending` is what the name ends with; `option`, the box under the list (ticked or not);
 *  `line`, what goes into the file, said under it. */
export interface PanelFormat { id: string; label: string; ending: string; option?: { label: string; on: boolean }; line: string }
/** `start`: the folder the panel opens in (the Downloads folder Albula uses, from its server); only where it starts, the
 *  person chooses. */
export interface PanelSpec { title: string; name: string; formats: PanelFormat[]; format: string; start?: string }
export type PanelAnswer = { token: string; file: string; folder: string; format: string; option: boolean } | { cancelled: true } | { error: string };

// ── The file, by token (no AppKit; tested in tools/build.test.ts, "the window's save panel …") ──

/** `there`: the file of that name when the panel was answered (the person agreed to replace it), or null. */
interface Chosen { path: string; ending: string; there: { ino: number | null; mtime: number } | null; part?: string; file?: Deno.FsFile; bytes: number }
const chosen = new Map<string, Chosen>();

const base = (p: string) => p.replace(/^.*[/\\]/, "");
const dir = (p: string) => p.slice(0, p.length - base(p).length).replace(/[/\\]$/, "") || "/";

/** The name with the format's ending: the panel's own name when it has it, else the ending added. */
export function withEnding(name: string, ending: string): string {
  return name.toLowerCase().endsWith(ending.toLowerCase()) ? name : `${name}${ending}`;
}

/** The name with its ending changed from one format's to another's (the list's choice changes the name's ending, as in
 *  Preview). Endings longest first: ".seg.nrrd" before ".nrrd"; each ending's last part counts too (".nrrd" of
 *  ".seg.nrrd": the panel selects a name up to its last dot, so a name typed over the selection keeps ".nrrd"; the 5e
 *  critic, finding 7). One ending, the format's: "Liver.nrrd" and "Liver.obj" become "Liver.seg.nrrd". */
export function changeEnding(name: string, endings: readonly string[], to: string): string {
  const all = [...new Set([...endings, to].flatMap((e) => [e, e.slice(e.lastIndexOf("."))]))].sort((a, b) => b.length - a.length);
  const old = all.find((e) => name.length > e.length && name.toLowerCase().endsWith(e.toLowerCase()));
  return `${old ? name.slice(0, name.length - old.length) : name}${to}`;
}

/** An ending a format may have: a dot and a few letters, digits or dots; never a slash (the 5e critic, finding 13: the
 *  window does not trust the page for where the file goes). */
export const plainEnding = (e: unknown): e is string => typeof e === "string" && /^\.[A-Za-z0-9]+(\.[A-Za-z0-9]+)*$/.test(e) && e.length <= 16;

const stamp = (p: string): { ino: number | null; mtime: number } | null => {
  try { const st = Deno.statSync(p); return { ino: st.ino ?? null, mtime: st.mtime?.getTime() ?? 0 }; } catch { return null; }
};

/** The file's name at the end: the one chosen, unless a file of that name appeared (or was changed) after the panel was
 *  answered, which the person was not asked about (the 5e critic, finding 1: a second save to the same name, started
 *  while the first was being made, replaced it unasked). Then the first free "name (2)", "name (3)" … beside it. */
function finalPath(c: Chosen): string {
  const now = stamp(c.path);
  if (!now || (c.there && now.ino === c.there.ino && now.mtime === c.there.mtime)) return c.path;
  const stem = c.path.slice(0, c.path.length - c.ending.length);
  for (let n = 2; n < 1000; n++) if (!stamp(`${stem} (${n})${c.ending}`)) return `${stem} (${n})${c.ending}`;
  throw new Error("no free name");
}

/** A token for a file the person chose in the panel (`path`, ending in `ending`). What is there now under that name is
 *  noted: only that file may be replaced (the panel asked), never one that appears later. */
export function remember(path: string, ending = path.slice(path.lastIndexOf("."))): string {
  const token = crypto.randomUUID();
  chosen.set(token, { path, ending, there: stamp(path), bytes: 0 });
  return token;
}

/** Words for a failure to write: the disk full said plainly. */
function words(e: unknown): string {
  const m = (e as Error)?.message ?? String(e);
  if (/No space left|ENOSPC|os error 28/i.test(m)) return "The disk is full; nothing was saved there.";
  if (/Permission denied|EACCES|EPERM|os error 13|os error 1\b|Operation not permitted/i.test(m)) return "This computer did not allow Albula to write there; nothing was saved.";
  if (/Read-only|EROFS|os error 30/i.test(m)) return "That disk can only be read; nothing was saved.";
  if (/name too long|ENAMETOOLONG|os error 63/i.test(m)) return "The name is too long for that disk; nothing was saved. Choose a shorter name.";
  if (/Is a directory|EISDIR|os error 21/i.test(m)) return "A folder has that name; nothing was saved. Choose another name.";
  // Plain words only (the 5e critic, finding 10: the system's message carried paths); the message goes to the log.
  console.error(`Albula's window could not write a file: ${m}`);
  return "It could not be written there; nothing was saved.";
}

/** The part file made, new, beside the file chosen. */
export function fileOpen(token: string): { ok: true } | { error: string } {
  const c = chosen.get(token);
  if (!c) return { error: "That file was not chosen in the panel." };
  if (c.file) return { error: "That file is already being written." };
  // One writer per place (the 5e critic, finding 1).
  for (const [t, o] of chosen) if (t !== token && o.file && o.path === c.path) return { error: "A file of that name is being written there now; nothing was saved. Choose another name." };
  // A short part name (the 5e critic, finding 10: the chosen name plus 13 letters could be too long for the disk).
  const part = `${dir(c.path)}/.albula-${token.slice(0, 8)}.part`;
  try {
    try { Deno.removeSync(part); } catch { /* none left from before */ }
    c.file = Deno.openSync(part, { write: true, createNew: true });
    c.part = part;
    c.bytes = 0;
    return { ok: true };
  } catch (e) {
    chosen.delete(token);
    return { error: words(e) };
  }
}

const fromBase64 = (b64: string): Uint8Array => {
  const f = (Uint8Array as unknown as { fromBase64?: (s: string) => Uint8Array }).fromBase64;
  if (f) return f(b64);
  const s = atob(b64), out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
};

/** A piece written. On a failure the part file is removed and the token forgotten. */
export function fileWrite(token: string, b64: string): { ok: true; bytes: number } | { error: string } {
  const c = chosen.get(token);
  if (!c?.file) return { error: "That file is not open." };
  try {
    const bytes = typeof b64 === "string" ? fromBase64(b64) : new Uint8Array();
    let at = 0;
    while (at < bytes.length) at += c.file.writeSync(bytes.subarray(at));
    c.bytes += bytes.length;
    return { ok: true, bytes: c.bytes };
  } catch (e) {
    drop(token, c);
    return { error: words(e) };
  }
}

function drop(token: string, c: Chosen): void {
  try { c.file?.close(); } catch { /* closed */ }
  if (c.part) try { Deno.removeSync(c.part); } catch { /* gone */ }
  chosen.delete(token);
}

/** Kept: the part file renamed to the name chosen; its name, folder and size. Not kept: removed. */
export function fileClose(token: string, keep: boolean): { ok: true; file: string; folder: string; bytes: number } | { ok: true; cancelled: true } | { error: string } {
  const c = chosen.get(token);
  if (!c) return keep ? { error: "That file is not open." } : { ok: true, cancelled: true };
  if (!keep || !c.file || !c.part) { drop(token, c); return { ok: true, cancelled: true }; }
  try {
    c.file.syncSync();
    c.file.close();
    c.file = undefined;
    const to = finalPath(c);
    Deno.renameSync(c.part, to);
    chosen.delete(token);
    return { ok: true, file: base(to), folder: dir(to), bytes: c.bytes };
  } catch (e) {
    drop(token, c);
    return { error: words(e) };
  }
}

/** Every part file still open removed (the window closing). */
export function dropAll(): void {
  for (const [t, c] of [...chosen]) drop(t, c);
}

// ── The panel (macOS, AppKit) ──

function loadObjc() {
  return Deno.dlopen("/usr/lib/libobjc.A.dylib", {
    objc_getClass: { parameters: ["buffer"], result: "pointer" },
    sel_registerName: { parameters: ["buffer"], result: "pointer" },
    objc_allocateClassPair: { parameters: ["pointer", "buffer", "usize"], result: "pointer" },
    objc_registerClassPair: { parameters: ["pointer"], result: "void" },
    class_addMethod: { parameters: ["pointer", "pointer", "pointer", "buffer"], result: "bool" },
    send: { name: "objc_msgSend", parameters: ["pointer", "pointer"], result: "pointer" },
    send_p: { name: "objc_msgSend", parameters: ["pointer", "pointer", "pointer"], result: "pointer" },
    send_ppp: { name: "objc_msgSend", parameters: ["pointer", "pointer", "pointer", "pointer", "pointer"], result: "pointer" },
    send_pppp: { name: "objc_msgSend", parameters: ["pointer", "pointer", "pointer", "pointer", "pointer", "pointer"], result: "void" },
    send_buf: { name: "objc_msgSend", parameters: ["pointer", "pointer", "buffer"], result: "pointer" },
    send_i64: { name: "objc_msgSend", parameters: ["pointer", "pointer", "i64"], result: "pointer" },
    send_bool: { name: "objc_msgSend", parameters: ["pointer", "pointer", "bool"], result: "void" },
    send_rect: { name: "objc_msgSend", parameters: ["pointer", "pointer", { struct: ["f64", "f64", "f64", "f64"] }], result: "pointer" },
    send_rect_bool: { name: "objc_msgSend", parameters: ["pointer", "pointer", { struct: ["f64", "f64", "f64", "f64"] }, "bool"], result: "pointer" },
    ask_i64: { name: "objc_msgSend", parameters: ["pointer", "pointer"], result: "i64" },
  } as const).symbols;
}
let objcSymbols: ReturnType<typeof loadObjc> | undefined;
const objc = () => (objcSymbols ??= loadObjc());
const enc = new TextEncoder();
const cstr = (s: string) => enc.encode(s + "\0");
const cls = (name: string) => objc().objc_getClass(cstr(name));
const sel = (name: string) => objc().sel_registerName(cstr(name));
const ns = (s: string) => objc().send_buf(cls("NSString"), sel("stringWithUTF8String:"), cstr(s));
const js = (p: Deno.PointerValue): string => {
  const c = p ? objc().send(p, sel("UTF8String")) : null;
  return c ? Deno.UnsafePointerView.getCString(c) : "";
};
const rect = (x: number, y: number, w: number, h: number) => new Float64Array([x, y, w, h]);
/** NSTextAlignmentRight: 2 where AppKit uses iOS's values (arm64), 1 on Intel Macs. */
const RIGHT = Deno.build.arch === "aarch64" ? 2 : 1;

/** What the panel shows now, for the list's and the box's actions. */
let current: { spec: PanelSpec; panel: Deno.PointerValue; popup: Deno.PointerValue; box: Deno.PointerValue; line: Deno.PointerValue; options: Map<string, boolean> } | undefined;
// Kept for the life of the program: AppKit holds their pointers (macmenu.ts: a callback collected while AppKit holds it
// crashes the app at its first use).
let callbacks: unknown[] | undefined;
let target: Deno.PointerValue | undefined;

function shown(): void {
  if (!current) return;
  const { spec, popup, box, line, panel, options } = current;
  const f = spec.formats[Number(objc().ask_i64(popup, sel("indexOfSelectedItem")))] ?? spec.formats[0];
  objc().send_bool(box, sel("setHidden:"), !f.option);
  if (f.option) {
    objc().send_p(box, sel("setTitle:"), ns(f.option.label));
    objc().send_i64(box, sel("setState:"), (options.get(f.option.label) ?? f.option.on) ? 1n : 0n);
  }
  objc().send_p(line, sel("setStringValue:"), ns(f.line));
  // The name's ending follows the format chosen (Preview's Export does the same).
  const name = js(objc().send(panel, sel("nameFieldStringValue")));
  objc().send_p(panel, sel("setNameFieldStringValue:"), ns(changeEnding(name, spec.formats.map((x) => x.ending), f.ending)));
}

function makeTarget(): Deno.PointerValue {
  if (target) return target;
  const formatChanged = new Deno.UnsafeCallback({ parameters: ["pointer", "pointer", "pointer"], result: "void" }, () => { try { shown(); } catch { /* the panel stays as it was */ } });
  const boxChanged = new Deno.UnsafeCallback({ parameters: ["pointer", "pointer", "pointer"], result: "void" }, () => {
    if (!current) return;
    const f = current.spec.formats[Number(objc().ask_i64(current.popup, sel("indexOfSelectedItem")))];
    // ONE CHOICE PER BOX, not per format (the 5e critic, finding 13): "Closed, for 3D printing" is the same for STL and OBJ.
    if (f?.option) current.options.set(f.option.label, objc().ask_i64(current.box, sel("state")) === 1n);
  });
  callbacks = [formatChanged, boxChanged];
  let c = cls("AlbulaSavePanelTarget");
  if (!c) {
    c = objc().objc_allocateClassPair(cls("NSObject"), cstr("AlbulaSavePanelTarget"), 0n);
    objc().class_addMethod(c, sel("albulaFormatChanged:"), formatChanged.pointer, cstr("v@:@"));
    objc().class_addMethod(c, sel("albulaBoxChanged:"), boxChanged.pointer, cstr("v@:@"));
    objc().objc_registerClassPair(c);
  }
  target = objc().send(objc().send(c, sel("alloc")), sel("init"));
  return target;
}

function label(text: string, x: number, y: number, w: number, right = false, h = 18): Deno.PointerValue {
  // Two lines where there is room for two (the 5e critic, finding 3: one line cut "… named and colored" off).
  const l = objc().send_p(cls("NSTextField"), sel(h > 18 ? "wrappingLabelWithString:" : "labelWithString:"), ns(text));
  objc().send_rect(l, sel("setFrame:"), rect(x, y, w, h));
  if (right) objc().send_i64(l, sel("setAlignment:"), BigInt(RIGHT));
  return l;
}

/** PART FILES REMOVED AT QUIT (the 5e critic, finding 8): ⌘Q ends the program through AppKit without the window's loop
 *  returning, so open.ts's dropAll after it does not run; AppKit's "will terminate" notice does. Installed once. */
let quitCleanup: unknown;
function installQuitCleanup(): void {
  if (quitCleanup) return;
  const cb = new Deno.UnsafeCallback({ parameters: ["pointer", "pointer", "pointer"], result: "void" }, () => { try { dropAll(); } catch { /* quitting */ } });
  quitCleanup = cb;
  const c = objc().objc_allocateClassPair(cls("NSObject"), cstr("AlbulaQuitCleanup"), 0n);
  if (!c) return;
  objc().class_addMethod(c, sel("albulaWillTerminate:"), cb.pointer, cstr("v@:@"));
  objc().objc_registerClassPair(c);
  const o = objc().send(objc().send(c, sel("alloc")), sel("init"));
  objc().send_pppp(objc().send(cls("NSNotificationCenter"), sel("defaultCenter")), sel("addObserver:selector:name:object:"), o, sel("albulaWillTerminate:"), ns("NSApplicationWillTerminateNotification"), null);
}

/** The panel shown, modal; the file chosen, its format and its option; or cancelled. Starts in `start` (Downloads). */
export function savePanel(spec: PanelSpec, start: string): PanelAnswer {
  if (Deno.build.os !== "darwin") return { error: "The system's Save panel is not reached on this computer yet." };
  if (!spec?.formats?.length || typeof spec.name !== "string" || !spec.formats.every((f) => plainEnding(f?.ending))) return { error: "Nothing to save." };
  installQuitCleanup();
  const t = makeTarget();
  const panel = objc().send(cls("NSSavePanel"), sel("savePanel"));
  objc().send_p(panel, sel("setTitle:"), ns(spec.title || "Save as file"));
  objc().send_p(panel, sel("setNameFieldLabel:"), ns("Save As:"));
  objc().send_p(panel, sel("setPrompt:"), ns("Save"));
  objc().send_bool(panel, sel("setCanCreateDirectories:"), true);
  objc().send_bool(panel, sel("setExtensionHidden:"), false);
  objc().send_bool(panel, sel("setCanSelectHiddenExtension:"), false);
  // No Tags field: the file is written by the window, not by AppKit, so a tag typed there would reach nothing (the 5e
  // critic, finding 5).
  objc().send_bool(panel, sel("setShowsTagField:"), false);
  // Where it opens: the folder the page names when it is a folder on this computer, else `start` (the Downloads folder).
  const at = typeof spec.start === "string" && spec.start.startsWith("/") && (() => { try { return Deno.statSync(spec.start!).isDirectory; } catch { return false; } })() ? spec.start : start;
  if (at) objc().send_p(panel, sel("setDirectoryURL:"), objc().send_p(cls("NSURL"), sel("fileURLWithPath:"), ns(at)));
  const first = Math.max(0, spec.formats.findIndex((f) => f.id === spec.format));
  objc().send_p(panel, sel("setNameFieldStringValue:"), ns(withEnding(spec.name, spec.formats[first].ending)));

  // THE BOTTOM, AS PREVIEW'S EXPORT: Format, the format's own option, the line on what goes in.
  const W = 480, H = 104, L = 110, X = L + 8;
  const view = objc().send_rect(objc().send(cls("NSView"), sel("alloc")), sel("initWithFrame:"), rect(0, 0, W, H));
  const popup = objc().send_rect_bool(objc().send(cls("NSPopUpButton"), sel("alloc")), sel("initWithFrame:pullsDown:"), rect(X, H - 30, 300, 26), false);
  for (const f of spec.formats) objc().send_p(popup, sel("addItemWithTitle:"), ns(f.label));
  objc().send_i64(popup, sel("selectItemAtIndex:"), BigInt(first));
  objc().send_p(popup, sel("setTarget:"), t);
  objc().send_p(popup, sel("setAction:"), sel("albulaFormatChanged:"));
  const box = objc().send_ppp(cls("NSButton"), sel("checkboxWithTitle:target:action:"), ns(""), t, sel("albulaBoxChanged:"));
  objc().send_rect(box, sel("setFrame:"), rect(X, H - 54, 340, 20));
  const line = label("", X, 4, W - X - 4, false, 36);
  for (const v of [label("Format:", 0, H - 26, L, true), popup, box, label("Structures:", 0, 22, L, true), line]) objc().send_p(view, sel("addSubview:"), v);
  objc().send_p(panel, sel("setAccessoryView:"), view);

  current = { spec, panel, popup, box, line, options: new Map(spec.formats.filter((f) => f.option).map((f) => [f.option!.label, f.option!.on])) };
  try {
    shown();
    const answer = objc().ask_i64(panel, sel("runModal"));
    if (answer !== 1n) return { cancelled: true };
    const f = spec.formats[Number(objc().ask_i64(popup, sel("indexOfSelectedItem")))] ?? spec.formats[first];
    const path = js(objc().send(objc().send(panel, sel("URL")), sel("path")));
    if (!path) return { error: "The panel gave no file." };
    // A name typed without the ending gets it; a file of that name already there is not replaced unasked.
    // One ending, the format's (the 5e critic, finding 7).
    const full = changeEnding(path, spec.formats.map((x) => x.ending), f.ending);
    if (full !== path) {
      let there = false;
      try { Deno.statSync(full); there = true; } catch { /* free */ }
      if (there) return { error: `A file named ${base(full)} is already there; nothing was saved. Choose another name.` };
    }
    return { token: remember(full, f.ending), file: base(full), folder: dir(full), format: f.id, option: f.option ? (current.options.get(f.option.label) ?? f.option.on) : false };
  } finally {
    current = undefined;
  }
}
