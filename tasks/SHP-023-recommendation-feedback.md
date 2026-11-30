# SHP-023: Recommendation feedback

| Field | Value |
|---|---|
| Status | done |
| Priority | P1 (started on 01/12 with the owner's approval while A finishes P0 import work) |
| Feature | F12 (`specs/features.md`) |
| Area | ai-services, frontend |
| Owner | B |
| Depends on | SHP-017, SHP-018 |
| Branch | feat/SHP-023-recommendation-feedback |

## Goal
"Hữu ích" and "Không phù hợp" on every recommendation card; "Không phù hợp" hides the card until its signal changes (`specs/domains.md` §9).

## Scope
**In:** ai-services `recommendations/feedback.py` (`meta.recommendation_feedback`), `PUT /internal/v1/workspaces/{id}/recommendations/{recommendationId}/feedback`, feedback applied before the 10-item cut and in the overview highlights; frontend `useRecommendationFeedback` (optimistic, rolled back on error), buttons wired in "Đề xuất", MSW handler; contract `400 ValidationError` on the endpoint.

## Rules
- The signal of a recommendation is its id (horizon, signal, product/channel). It "changes" when its evidence numbers change; a `not_relevant` answer is then ignored and the card is shown again without feedback.
- `useful` is returned as `feedback: "useful"` while the signal is unchanged.

## Acceptance criteria
- [x] Table-driven unit test of the hide/show rule (no answer, hidden, changed signal, useful, useful on a changed signal).
- [x] Integration tests: 204 and hidden from the list and the overview; shown again after the evidence changes; `useful` returned; 404 unknown id; 400 invalid value; 401 without token.
- [x] Component tests: "Không phù hợp" hides the card and stays hidden after reload; "Hữu ích" is pressed; a failed save brings the card back.
- [x] Checked at 1440px with MSW.

## Log
- 2026-12-01: created and implemented.
- 2026-12-01: merged into main; done.
