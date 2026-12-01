# SHP-015: Product merging (suggest, confirm, apply)

| Field | Value |
|---|---|
| Status | done |
| Priority | P0 |
| Feature | F05, F06 (`specs/features.md`) |
| Area | ai-services |
| Owner | B (taken over from A on 01/12) |
| Depends on | SHP-009 |
| Branch | feat/SHP-015-product-merging |

## Goal
After an import the user sees "Có N nhóm sản phẩm có thể trùng", confirms groups once, and every metric, answer and recommendation aggregates by group under the shortest name (`specs/domains.md` §5).

## Scope
**In:** `products/groups.py` (`meta.product_groups`, `meta.product_group_members`, `product_aliases`), SuggestProductGroups after RefreshCatalog (`catalog/refresh.py`; `ImportReport.productGroupSuggestions` updated), `GET /product-groups`, `POST …/accept` (`excludeMemberIds`), `POST …/reject`, `DELETE …/{groupId}` with view rebuild, `build_sample_workspace.py` confirming the manifest's groups; contract `400 ValidationError` on list and accept.
**Out:** UI (SHP-026, SHP-031, done), embeddings (cut 2 in `tasks/README.md`: normalized-name matching only).

## Rules
- Names from the `product` columns of sales (transaction) tables. Same group when equal after removing diacritics, case, brackets and the word "size", and collapsing spaces.
- Confidence 0,95 when names differ only in case or spacing, else 0,85. Display name: shortest; on a tie the most frequent, then alphabetical.
- A later import adds matching names to a `confirmed` group automatically (removed names stay out); a `rejected` group is never suggested again; undo deletes the group.

## Acceptance criteria
- [x] Table-driven tests of the name key with sample pairs; display name; suggest, accept, reject, auto-merge, no re-suggestion; accept with < 2 names → `rejected`.
- [x] Integration tests: list with status filter, accept with a removed name, 409 on a second accept, reject, undo 204/404, 400s, 401; overview top products aggregate after accept and split after undo; import report counts the suggestions.
- [x] On the sample workspace the suggestions equal the 12 groups of `expected.json` (names and display names).

## Log
- 2026-12-01: created; owner changed from A to B. Implemented.
- 2026-12-01: sample workspace rebuilt with `build_sample_workspace.py`: 12/12 manifest groups confirmed; top products and recommendations use the merged names ("Trà sữa trân châu (L)").
- 2026-12-01: merged into main; done.
