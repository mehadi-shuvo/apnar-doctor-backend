# Apnar Doctor Backend Agent Guidance

- Read `../MASTER_ROADMAP.md`, this repository's `PROGRESS.md`, and the relevant TRD reference before changing a feature; do not repeatedly read the full TRD.
- Inspect the smallest relevant existing implementation first; reuse modules, services, DTOs, guards, repositories, and utilities.
- Work on one explicitly approved task ID at a time. Do not automatically start the next milestone, refactor unrelated code, add dependencies, or modify another repository without authorization.
- Keep changes focused and preserve unrelated working-tree changes. Never expose secrets/patient data or perform destructive database actions without explicit approval.
- For cross-repository work: backend API → backend automated tests → dashboard/mobile integration → frontend checks → manual QA → documentation update. A backend component can be DONE, but a full feature remains PARTIAL until required clients integrate.
- Prefer focused checks during development and broader regression at milestone boundaries. Never claim tests passed unless executed. Prioritize automated tests for auth, RBAC, ownership, payments, concurrency, and integrity; use manual QA for UI and complete journeys.
- After approved work, update the matching roadmap task and `PROGRESS.md` with factual implementation/blocker/test evidence; preserve history and avoid unrelated rewrites.
