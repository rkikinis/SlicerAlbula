// THE MANUAL'S PAGES, made at build time (MANUAL.md; Ron, 2026-11-22, 22:42: "Manual writing: yes"; 2026-11-23, 03:17: "B",
// its own browser tab). Each module's `albula/<module>/manual.md` becomes `manual/<module>.html` in the built page's
// folder, with `manual/index.html` (the contents) and `manual/pages.json` (the modules that have a page: the frame shows
// "More in the manual" for those only). Served by Albula under its door, so there without internet.
//
// ONE FIXED SET OF MARKS (MANUAL.md): headings (#, ##, ###), paragraphs, numbered and plain lists, **bold**, *italic*,
// `code`, ``` code blocks ``` (shown as written), [links](https://…). No HTML written in a page reaches the browser (all of
// it is escaped); anything else (an image, a table, a nested list) is shown as its text, any of the fixed marks in it read.
// A link goes only to a web address (http, https) or to another page of the manual; an address with ")" in it is not
// one.

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

/** One line's marks. Code and links are taken out first, from the text as written, so nothing inside them is read as a
 *  mark (the manual's critic 2026-11-23, finding 5); then the rest is escaped and its bold and italic read. */
function inline(text: string): string {
  const held: string[] = [];
  const hold = (html: string) => { held.push(html); return `\u0000${held.length - 1}\u0000`; };
  let s = text.replace(/\u0000/g, "");
  s = s.replace(/`([^`]+)`/g, (_, c) => hold(`<code>${esc(c)}</code>`));
  // A link: [label](address), the address a web address or a page of the manual; an image (![…](…)) is left as text.
  s = s.replace(/(!?)\[([^\]]+)\]\(([^()\s]+)\)/g, (all, bang, label, href) => {
    if (bang) return all;
    const web = /^https?:\/\/[^\s"'<>]+$/i.test(href);
    if (!web && !/^[a-z0-9-]+\.html(#[a-z0-9-]+)?$/i.test(href)) return all;
    return hold(`<a href="${esc(href)}"${web ? ' rel="noopener"' : ""}>${esc(label)}</a>`);
  });
  s = esc(s);
  s = s.replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>");
  s = s.replace(/(^|[^*])\*([^*\s][^*]*)\*/g, "$1<i>$2</i>");
  return s.replace(/\u0000(\d+)\u0000/g, (_, i) => held[Number(i)]);
}

/** An anchor for a heading: "Segment a scan" -> "segment-a-scan". */
export const anchorOf = (heading: string) => heading.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** A page's Markdown as HTML (the fixed set of marks), with its title (the first # heading) and its ## headings. */
export function markdownToHtml(md: string): { title: string; html: string; sections: { title: string; anchor: string }[] } {
  const lines = md.replace(/\r\n?/g, "\n").split("\n");
  const out: string[] = [];
  const sections: { title: string; anchor: string }[] = [];
  let title = "";
  let para: string[] = [];
  let list: { kind: "ol" | "ul"; items: string[] } | undefined;
  const endPara = () => { if (para.length) { out.push(`<p>${inline(para.join(" "))}</p>`); para = []; } };
  const endList = () => { if (list) { out.push(`<${list.kind}>${list.items.map((i) => `<li>${inline(i)}</li>`).join("")}</${list.kind}>`); list = undefined; } };
  let fence: string[] | undefined;
  for (const line of lines) {
    // A code block (```): shown as the text it is, no mark read (finding 5).
    if (/^\s*```/.test(line)) {
      if (fence) { out.push(`<pre>${esc(fence.join("\n"))}</pre>`); fence = undefined; } else { endPara(); endList(); fence = []; }
      continue;
    }
    if (fence) { fence.push(line); continue; }
    const h = /^(#{1,3})\s+(.*)$/.exec(line);
    const ol = /^\s*\d+\.\s+(.*)$/.exec(line);
    const ul = /^\s*[-*]\s+(.*)$/.exec(line);
    const more = /^\s{2,}(\S.*)$/.exec(line);
    if (h) {
      endPara(); endList();
      const t = h[2].trim();
      if (h[1].length === 1 && !title) { title = t; out.push(`<h1>${inline(t)}</h1>`); continue; }
      const a = anchorOf(t);
      if (h[1].length === 2) sections.push({ title: t, anchor: a });
      out.push(`<h${h[1].length} id="${a}">${inline(t)}</h${h[1].length}>`);
    } else if (ol || ul) {
      endPara();
      const kind = ol ? "ol" : "ul";
      if (list && list.kind !== kind) endList();
      if (!list) list = { kind, items: [] };
      list.items.push((ol ?? ul)![1]);
    } else if (more && list) {
      list.items[list.items.length - 1] += " " + more[1];
    } else if (!line.trim()) {
      endPara(); endList();
    } else {
      endList();
      para.push(line.trim());
    }
  }
  if (fence) out.push(`<pre>${esc(fence.join("\n"))}</pre>`);
  endPara(); endList();
  return { title, html: out.join("\n"), sections };
}

// ALBULA'S OWN COLORS (its frame is dark only, frame.css; the approved mockup's; finding 7), light only on paper.
const STYLE = `
:root { --bg:#2e261e; --fg:#fbf9f5; --muted:#b9ad97; --line:rgba(255,255,255,.16); --accent:#f8d764; --side:#241d17; color-scheme: dark; }
* { box-sizing: border-box; }
body { margin:0; background:var(--bg); color:var(--fg); font:15px/1.55 ui-sans-serif, system-ui, -apple-system, "Helvetica Neue", sans-serif; display:flex; min-height:100vh; }
nav { width:230px; flex:none; background:var(--side); border-right:1px solid var(--line); padding:18px 14px; position:sticky; top:0; height:100vh; overflow:auto; font-size:14px; }
nav .brand { font-weight:700; margin-bottom:12px; color:var(--accent); }
nav a { display:block; color:var(--fg); text-decoration:none; padding:3px 6px; border-radius:5px; }
nav a.on { color:var(--accent); font-weight:600; }
nav a.sub { padding-left:18px; color:var(--muted); font-size:13px; }
main { flex:1; max-width:760px; padding:22px 32px 60px; }
h1 { font-size:26px; margin:0 0 8px; } h2 { font-size:19px; margin:26px 0 6px; color:var(--accent); } h3 { font-size:16px; margin:18px 0 4px; }
a { color:var(--accent); } code, pre { font:13px ui-monospace, Menlo, monospace; background:var(--side); border-radius:4px; } code { padding:1px 4px; } pre { padding:8px 10px; white-space:pre-wrap; }
li { margin:3px 0; }
@media (max-width: 700px) { body { display:block; } nav { width:auto; height:auto; position:static; border-right:0; border-bottom:1px solid var(--line); } main { padding:16px; } }
@media print { :root { --bg:#fff; --fg:#000; --muted:#444; --accent:#5a4500; --side:#f2f2f2; color-scheme: light; } nav { display:none; } }
`;

/** Every page of the manual, by file name, from each module's Markdown (`pages`, in the order the contents list them). */
export function manualFiles(pages: { module: string; md: string }[]): Map<string, string> {
  // A module's name is its folder's: plain, and never "index" (the contents) (finding 6).
  const bad = pages.find((p) => !/^[a-z0-9-]+$/.test(p.module) || p.module === "index");
  if (bad) throw new Error(`A module named "${bad.module}" cannot have a page of the manual.`);
  const made = pages.map((p) => ({ module: p.module, ...markdownToHtml(p.md) })).map((p) => ({ ...p, title: p.title || p.module }));
  const nav = (on?: string) => `<nav><div class="brand">Albula manual</div><a href="index.html"${on === undefined ? ' class="on"' : ""}>Contents</a>` +
    made.map((p) => `<a href="${p.module}.html"${p.module === on ? ' class="on"' : ""}>${esc(p.title)}</a>` +
      (p.module === on ? p.sections.map((s) => `<a class="sub" href="#${s.anchor}">${inline(s.title)}</a>`).join("") : "")).join("") + `</nav>`;
  const page = (title: string, on: string | undefined, body: string) =>
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">` +
    // Nothing runs in a page of the manual (finding 6).
    `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src 'self'">` +
    `<title>${esc(title)} · Albula manual</title><style>${STYLE}</style></head><body>${nav(on)}<main>${body}</main></body></html>\n`;
  const files = new Map<string, string>();
  for (const p of made) files.set(`${p.module}.html`, page(p.title, p.module, p.html));
  files.set("index.html", page("Contents", undefined, `<h1>Albula manual</h1><p>One page for each part of Albula. Each module's Help in Albula has the short how-to; this is the rest.</p><ul>` +
    made.map((p) => `<li><a href="${p.module}.html">${esc(p.title)}</a></li>`).join("") + `</ul>`));
  files.set("pages.json", JSON.stringify(made.map((p) => p.module)) + "\n");
  return files;
}
