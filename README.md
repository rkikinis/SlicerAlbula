# SlicerAlbula

> **This is version 2 of Albula**, rebuilt around a smaller core. Its code is the branch [`albula-v2`](https://github.com/rkikinis/SlicerLive/tree/albula-v2) of rkikinis/SlicerLive.
> **Version 1 is over there:** this repository's branch [`v1`](https://github.com/rkikinis/SlicerAlbula/tree/v1), and its code, the branch [`albula`](https://github.com/rkikinis/SlicerLive/tree/albula) of rkikinis/SlicerLive.

⚠️ **EXPERIMENTAL & AI-ASSISTED**: an early-stage research project deliberately written with AI-assisted coding. Expect rapid change, incomplete features and rough edges.

> ## This software is not intended for clinical use.
> ## SlicerAlbula is NOT an FDA cleared or approved medical device.

## What this is

SlicerAlbula is my sandbox. I want to experiment on how to improve the user experience. I am
leveraging my decades of experience, which I put into writing in 2014 in
[Ron's Rules for Tools](Contents/docs/RULES-FOR-TOOLS.md). How they turn into the design of each module is in the
[Albula Module Design Rules](Contents/docs/MODULE-DESIGN-RULES.md).

It is work in progress, living out the "publish early, publish often" concept. It builds on the work of other people,
including [3D Slicer](https://github.com/Slicer/Slicer#readme), [SlicerLive](https://github.com/pieper/SlicerLive#readme) by
Steve Pieper and [haversack](https://github.com/mhalle/haversack#readme) by Michael Halle.

## What it does today

- **Databases of scans.** Folders of DICOM files, discs and exports go into a database made in the application. NRRD and NIfTI files open too.
- **Segmentation by AI.** TotalSegmentator, MOOSE and others, through haversack, on this computer.
- **The result, read by anatomy.** Structures are named and grouped by
  [Terminologia Anatomica](https://ta2viewer.openanatomy.org/), in slices and in 3D, drawn straight from the segmentation without
  surface extraction.
- **Volume rendering, window and level.**
- **Time series.** A gated cardiac CT plays as a beating heart.
- **Scenes.** A case comes back as it was on the screen, and can be packaged for another computer.

Version 1 had more: a segment editor, markups, transforms, a crop box, the comparison of two studies, sample data to
download, and [diffusion MRI](https://github.com/rkikinis/albula-diffusion). These are being moved to
version 2 one by one.

## Build and start it

There is no installer yet. It has been built and used only on Macs with Apple silicon. You need git,
[Deno](https://deno.land) at exactly the version named in `code/SlicerLive/DENO_VERSION` (the build refuses another), and
[uv](https://docs.astral.sh/uv/) for the AI segmentation.

```bash
git clone https://github.com/rkikinis/SlicerAlbula.git
```

```bash
git clone --branch albula-v2 https://github.com/rkikinis/SlicerLive.git SlicerAlbula/code/SlicerLive
```

```bash
cd SlicerAlbula && deno run -A tools/build.ts --serve
```

The first start also installs haversack, into this folder. To start without it, add `--no-haversack`. Then, for an icon to
double-click (Mac), `deno run -A tools/make-app.ts` makes `run/Albula.app`; it stays in this folder.

There are no scans here. [`Contents/data/README.md`](Contents/data/README.md) lists public CT cases from the
[Imaging Data Commons](https://portal.imaging.datacommons.cancer.gov), and `Contents/data/fetch-idc.py` downloads them. The tests
that read scans need databases that are not included.

The application's code is one snapshot commit on SlicerLive, brought up to date from time to time rather than with every change.
The comments in the code and the tools name working documents that are not public.

## What it is built on

- **[haversack](https://github.com/mhalle/haversack)**, Michael Halle. One command in front
  of every segmentation network. Nothing here wraps a network itself.
- **[SlicerLive](https://github.com/pieper/SlicerLive)** and **[live](https://github.com/pieper/live)**,
  Steve Pieper. The renderer and the application shell. Albula is a branch of his work.
- **[3D Slicer](https://slicer.org)**. The DICOM database layout, dcmqi, and the toolchain this
  interoperates with.
- **[Deno](https://deno.land)**. The application's own server, with the SQLite built into it
  for the database index.
- **[duckn](https://github.com/mhalle/duckn)**, Michael Halle, for the lossless DICOM–zarr
  round trip. The structure tree follows his [Open Anatomy Browser](https://www.openanatomy.org/).
- TotalSegmentator and the other networks, each cited with its paper inside the AI module.
  [dcmjs](https://github.com/dcmjs-org/dcmjs) for DICOM in the browser. Terminologia
  Anatomica and SNOMED CT for the names.

## Funding

Most 3D Slicer funding has come from government sources and many of those programs have
ended, so Slicer's funder list is not reproduced here. Current work, including
SlicerAlbula, is supported by NIH grant
[R01 CA310962](https://reporter.nih.gov/search/NqGZkegLQkaxQEbLxCXMdw/project-details/11343589#description).

## The name

The Albula Pass joins the Rhine valley to the Engadin, in Graubünden. It was a mule track in
Roman times — grain and wine going up, cheese, honey and hides coming back — and the bishops
of Chur took a toll on it through the Middle Ages. What prevented the building of a road was never the
summit: it was the gorge below Bergün, first blasted open with gunpowder in 1695; the post road came
in 1866 and the railway in 1903, which goes through the mountain instead and is a World
Heritage Site. That is the pattern I keep meeting: the hard part is rarely where you expect
it. Surface extraction took 118 seconds; the algorithm was fine and one loop in the webview's
JavaScript engine was not. Dates from Wikipedia's article on the
[Albula Pass](https://en.wikipedia.org/wiki/Albula_Pass). The road in the logo leads to
that pass.

## Contributing, license

Open an issue rather than a pull request — [CONTRIBUTING.md](CONTRIBUTING.md) says why.
Apache-2.0, see [LICENSE](LICENSE). Ron Kikinis, 2026.
