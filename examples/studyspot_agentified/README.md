# StudySpot | Northstar Campus

StudySpot is a fictional campus study-space website for the Open Agentic Web
Challenge. Its browser-based AI guide reads the page's schedule, lets a visitor
select an available study block, and creates a clearly labeled demo reservation
only after confirmation.

The page is static HTML, CSS and JavaScript. It has no backend and does not
connect to a real campus system. Room availability and reservations live only in
the current browser tab; refreshing resets them. No student account or personal
information is needed.

## Run locally

From the `agentic-web` repository root, serve the site with the project's CORS-aware
static server:

```powershell
node .\skills\agentify-website\scripts\serve_site.mjs .\examples\studyspot_agentified --port 8086
```

Open `http://127.0.0.1:8086/`. You can browse and select a space without an AI
key. To use the assistant, expand **AI model settings** and enter your own
provider credentials there. Never paste a key into chat or source files. The
assistant sends your messages and the page data it reads to the provider you
choose. When finished, delete the saved setup and close the tab.

Try:

- “Which study spaces are available today?”
- “Select the Team Room for the afternoon.”
- “Reserve the Maker Lab for the morning.”

## Agent network and actions

`northstar_campus` publishes the front agent `studyspot_guide` and a focused
`studyspot_booking_agent`. The front agent can read the schedule and change the
reversible selection; only the specialist can call the irreversible reservation
action. The network is the source of truth in `northstar_campus.hocon`; the
browser loads the generated `northstar_campus.network.json`.

| Action | Effect | What it does |
| --- | --- | --- |
| `get_site_state` | `read` | Returns spaces, today's schedule, current selection, version and site limits. |
| `update_selection` | `write` | Sets a reversible space/time draft; it does not reserve the slot. |
| `confirm_booking` | `irreversible` | Saves a demo reservation after the browser asks the visitor to confirm. |

The demo never reserves a real room. Its current schedule is available only for
today, and its in-memory state is not shared between visitors.
The manual booking flow opens an in-page review of the exact space, date, time,
and capacity. It rechecks the selected slot when you confirm; declined or stale
reviews do not save a reservation.

The copied reference runtime prompts before `irreversible` actions. The
repository's MVP spec also calls for confirmation before `write` actions; the
reference runtime currently executes `write` actions immediately. This site
limits its write action to a reversible draft selection and does not use it to
reserve or contact anything. The runtime is copied unchanged as required.

## Build and verify

From the repository root:

```powershell
node .\skills\agentify-website\scripts\build_network.mjs .\examples\studyspot_agentified\northstar_campus.hocon --manifest .\examples\studyspot_agentified\agent-manifest.json
node .\skills\agentify-website\scripts\build_network.mjs .\examples\studyspot_agentified\northstar_campus.hocon --manifest .\examples\studyspot_agentified\agent-manifest.json --check
node --test ".\examples\studyspot_agentified\tests\*.test.mjs"
node .\conformance\check_site.mjs http://127.0.0.1:8086/ --local-site
```

The conformance check uses only this local demo state. Without a
`CONFORMANCE_*` provider key, it skips its optional real-model request. It may
still use Chrome and its scripted test model.

## Publish for Devpost

Publish the contents of this folder at the root of a public HTTPS static site.
Keep `.well-known/`, `runtime/`, and `bridge/`. Configure the host to apply the
rules in `_headers`, especially CORS on the public agent files and the
`Content-Security-Policy` on `runtime/sandbox-worker.js`. Then run
`node conformance/check_site.mjs https://YOUR-SITE.example/` and submit that
public URL, the source repository, and a short demo video to Devpost.

The API key is entered by the visitor in the runtime's settings and is not
published in this repository. Use a provider that allows browser requests
(CORS), and use a low spending limit when testing.
