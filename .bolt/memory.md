# Project memory

## Product intent & audience

- NGO project management app for tracking projects through their lifecycle (Planning → Ongoing → Completed).
- Users manage projects via create/edit forms, list views, and detail modals.

## Brand personality & voice

- Practical, administrative tool; labels and UI text are clear and professional.
- Terminology is NGO-oriented (projects, statuses, archive).

## Visual design & UX direction

- Project list grouped by status: Ongoing on top, Planning middle, Completed at bottom (alphabetical within each group).
- Completed projects display a "Completed" badge/tag.
- Date ranges rendered as `DD Mon YYYY – DD Mon YYYY (N days)` with duration in days calculated from start/end dates.
- Form label for project name is "Project Title" (not "Title").
- Password inputs use `maxLength={16}` with "8 to 16 characters" hint.
- "Archived" tab removed from frontend navigation; archive action retained as background safety net only.

## Decisions, constraints & rationale

- **Backend is external/hosted separately** — not stored in this project repo. Frontend-only changes are made when backend cannot be modified directly.
- Project sorting implemented on frontend (sorting every received list) because backend sort order couldn't be changed from here.
- Backend archive logic intentionally left intact as a hidden safety net despite frontend tab removal.
- Password validation range changed from 8–72 to 8–16 on frontend; backend validation (`change-password`) still needs separate update on the hosted server.
- `duration_days` optionally available from backend but currently computed on frontend from start/end dates.

## Open questions & assumptions

- Backend `change-password` validation still allows up to 72 chars — needs update to 8–16 on the hosted server.
- Backend project sorting/ordering not confirmed; assuming frontend re-sort is sufficient for current needs.
- Whether backend returns `duration_days` is unconfirmed; frontend calculates it independently regardless.