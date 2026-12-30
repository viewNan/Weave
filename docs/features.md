# Features & demo guide

[← Back to Weave](../README.md)

**English** · [简体中文](features.zh-CN.md)

“Implemented” means the code exists in this repository; some modules require configured services.

## Main features

| Module | What it does | Current status |
| --- | --- | --- |
| **Personal Planet** | Eight-region 3D world, drag rotation, hover feedback, pause and reset, island close-ups that link to pages | Requires WebGL; regions without destinations are still empty |
| **Activity Roulette** | Work / study / rest pools, fatigue-aware selection, focus and break timers, pause and history | Browser storage in development; D1 in production |
| **Knowledge Backend** | Original files and versions, automatic background extraction and indexing, hybrid retrieval with source references | Independent Python + PostgreSQL / pgvector service; not wired into the frontend |

## More experiments

| Module | What it does | Current status |
| --- | --- | --- |
| **Atlas** | Searchable map library, example maps, typed nodes and relationships, hierarchy, folding and saved canvases | tldraw + D1 |
| **Morning Brief** | AI-generated briefs, source links, editable text, guided regeneration, history and push | Requires OpenAI and D1; scheduled by the Worker |
| **Eat** | Three daily menu candidates, actual meal records, ratings, recipes and categories | D1; AI recommendations require OpenAI |
| **Moments** | Private notes, typed or spoken; browse by week or month, look back on decisions, monthly look-back, text export, and read / add access for connected AI apps | D1; voice input requires OpenAI and recordings are not stored; not available on the demo site |
| **Collection** | Guides, web pages, pictures, prompts and ideas found elsewhere; paste one and AI writes the title, the summary and the tags and picks a category; with a map of similar items, and search by meaning and by words; connected AI apps can find, add, change and archive items ([setup, in Chinese](collection.md)) | D1; pictures need R2, search by meaning needs Vectorize and Workers AI; not available on the demo site |
| **Files** | Example file list with filename / project search | Mock data in the Console |
| **Notifications & settings** | Web Push subscriptions, test notifications, Morning Brief and Daily Recipe switches | D1 + VAPID; delivery requires device testing |

The Worker has scheduled entry points for Morning Brief at 09:50 JST and Daily Recipe at 18:00 JST. The local Next.js dev server does not execute cloud schedules.

## Demo guide

Start the frontend, then visit these paths on `http://127.0.0.1:3000`:

| Scene | Path | Try it |
| --- | --- | --- |
| Explore the planet | `/` | Drag, hover a region, then pause or reset the view |
| Pick your next activity | `/console/study` | Add activities, draw a round, and try the timer |
| Browse the workspace | `/console` | Explore the module navigation and narrow-screen sidebar |
| Map a design | `/console/atlas` | Initialize local D1, add the included examples, edit and save a map |
| Browse example files | `/console/files` | Search by filename or project |
| Try AI workflows | `/console/morning-brief`, `/console/eat` | Configure the required services before generating content |

For the independent knowledge backend, see the [backend setup and API examples](../backend/README.md). It is not a frontend route.

## More screens

![Atlas — an English demo map of the three main features](images/atlas.png)

## Data & demo boundaries

- The app supports English and Simplified Chinese. Use the language control on the planet homepage or Console header; the preference is saved in this browser. README language links switch documentation separately. The main screenshots show the English UI.
- Screenshots come from local runs: Atlas shows a locally created English demo map and Activity Roulette uses demo activities. No personal production data is shown.
- Knowledge-backend uploads are extracted and indexed automatically in the background, with per-version status and a reindex endpoint. Supported extraction includes Markdown/TXT, CSV/TSV, PDF text layers, DOCX, XLSX/XLSM, and PPTX; OCR is not supported. Text document creation and the ingestion script index synchronously through the same indexing function.
- The upload-to-search workflow is not wired into the frontend. Identical uploads with the same filename and SHA-256 reuse the current version; a new document with a different filename and matching content records links in version metadata. The README diagram describes the code flow; it is not evidence of a live database or embedding-service test.
