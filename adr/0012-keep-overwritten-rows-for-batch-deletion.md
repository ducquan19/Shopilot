---
id: ADR-0012
title: "Keep overwritten rows in a history schema so deleting a batch restores them"
status: accepted
date: 2026-12-03
deciders: [Tran Duc Quan]
supersedes: []
superseded_by: null
tags: [importing, data]
scope:
  - "ai-services/src/shopilot/importing/**"
  - "ai-services/src/shopilot/catalog/manage.py"
---

# ADR-0012: Keep overwritten rows in a history schema so deleting a batch restores them

## TL;DR
When a batch overwrites rows of earlier batches (same `record_id`, and `product` if present), the old rows move to `history.<table>` instead of being deleted. Deleting the overwriting batch moves them back. Views, metrics and Q&A keep reading `main` only.

## Context
- `specs/domains.md` §4: rows of a new batch with the same key **overwrite** existing rows. F06: deleting a batch removes all its rows.
- Before this decision an overwritten row was deleted, so deleting the newer batch lost data the user still saw listed as "Hoàn tất" in "Lần nhập". Uploading the same file twice and deleting the second upload emptied the workspace.
- Every reader (semantic views, catalog, row counts, quotas, Q&A sandbox) reads `main.<table>`; changing all of them to filter superseded rows was too risky for the deadline.

## Decision
1. On overwrite, `importing/history.py::supersede_keys` copies the old rows to `history.<physical_name>` (same columns plus `_superseded_by`, `_key_record`, `_key_product`) and deletes them from `main`, in the commit transaction.
2. `catalog/manage.py::delete_batch` calls `importing/history.py::delete_batch_rows`, which (a) hands rows the batch overwrote to the batch that later overwrote the batch's own rows with the same key, (b) drops the batch's own kept rows, (c) deletes the batch's live rows and restores the rows it overwrote.
3. When a user table is dropped, its history table is dropped too.

### Implementation rules
- **MUST**: only `importing/history.py` reads or writes the `history` schema.
- **MUST**: overwrite in `commit.py` goes through `supersede_keys`; no direct `DELETE` of earlier batches' rows.
- **MUST NOT**: expose `history` to views, the catalog, row counts, quotas or the Q&A sandbox.
- **MUST**: when a `main` column widens to text, the history column follows before rows are copied.
- **SHOULD**: add a test in `tests/api/test_manage_data.py` for any new overwrite or delete path.

## Alternatives considered
| Option | Why rejected |
|---|---|
| Keep all versions in `main` with a `_superseded_by` flag | Every reader would have to filter it; one missed filter double-counts revenue |
| Only warn in the delete dialog | Does not save the data; users would still lose rows by mistake |
| Re-import the earlier batches' source files | Staged files are deleted after commit (ADR-0007) |

## Consequences
- **Positive**: deleting a batch is reversible for the data it replaced; repeated uploads of the same file are safe to undo.
- **Negative**: overwritten rows take disk space and do not count toward the 500,000-row quota; a shop that re-uploads its full export each month keeps every previous version until it deletes batches or the workspace.
- **Negative**: tables without `record_id` are deduplicated by skipping identical rows, not overwritten; deleting the batch that first imported such a row still removes it.
- **Follow-up**: if disk use grows, cap kept versions per key or count them toward the quota.

## Verification
- `cd ai-services && uv run pytest tests/api/test_manage_data.py` (overlap, repeated upload, overwrite chains, deleting an overwritten batch, column type change).
- `grep -rn "history\." ai-services/src --include=*.py` matches only `importing/history.py`.

## Exceptions & escalation
- Ask a human before reading `history` from any other module or changing the overwrite rule in `specs/domains.md` §4.

## Revisit when
- A workspace's `history` rows exceed its `main` rows, or F06 gets an "undo delete".

## References
- `specs/domains.md` §4, `specs/features.md` F06, ADR-0007, `docs/architecture.md`

## Changelog
- 2026-12-03: Proposed by Tran Duc Quan
