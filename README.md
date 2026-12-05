# JAZ Grand Marsa · The Project World

Project site by Greenfield Consulting Corporation (GCC), project management consultant. Client: AICHT.
Operator: JAZ Hotels & Resorts. Design consultant: Studio Five.

The front page (`index.html`) is the project as an explorable world: the Master Plan as the world map,
places you enter and look around in (360° where a real panorama exists), the guest rooms, restaurant,
rooftop bar, pool, staff accommodation and site, the building services, the construction journey,
and the project record (programme, cost, procurement, MOM, RFI, submittals, risks, decisions)
attached to the places it concerns.

- Project world: `index.html` + `world/` (architecture, data rules and tools: [`world/README.md`](world/README.md))
- Document workspace (the source of the PM registers): `workspace.html`
- Project calendar: `resort/calendar.html`
- Light, text-readable version: `lite/index.html`

Run locally: `node tools/serve.js` then open http://127.0.0.1:8765/ .
After changing `workspace.html` regenerate the data:
`node tools/build-world-data.js && node tools/build-world-record.js && node tools/build-world-graph.js && node tools/build-world-index.js`.
QA: `node tools/qa-world.cjs` (Playwright; writes screenshots and a report).

Labels: images marked Studio Five are proposed design at concept stage; GCC concept images are for
discussion and are not approved design; photographs show the existing site. Facts come from the project
record; where the record is silent the site says "Data required" or "Not available yet".
