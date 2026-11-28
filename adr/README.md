# Architecture Decision Records (ADR)

This directory records the significant architectural and technical decisions made in this project: what we decided, why, and what we rejected.

> **For coding agents:** Before modifying code, check the index below for any **Accepted** ADR whose `scope` matches the files you are changing. Follow its **Implementation rules**. Do not re-propose options listed under **Alternatives considered** without new evidence. If a change would violate an ADR, stop and ask a human.

## Index

| ID | Title | Status | Date | Scope | Tags |
|---|---|---|---|---|---|
| [ADR-0000](template.md) | Record architecture decisions | Accepted | 2026-11-28 | `adr/**` | process |


<!-- Keep this table sorted by ID. Update it in the same PR that adds or changes an ADR. -->

## Statuses

| Status | Meaning | Agent behavior |
|---|---|---|
| **Proposed** | Under discussion, not yet binding | Informational only; do not enforce |
| **Accepted** | Active decision | Must follow |
| **Deprecated** | No longer recommended, not yet replaced | Avoid in new code; do not refactor existing code unless asked |
| **Superseded** | Replaced by a newer ADR | Ignore; follow the superseding ADR |
| **Rejected** | Considered and declined | Do not implement |

## When to write an ADR

Write one when a decision:

- Is hard or expensive to reverse (database, framework, protocol, data model)
- Affects multiple modules or the whole team
- Introduces a new dependency, pattern, or convention others must follow
- Resolves a recurring debate or a question that keeps coming up in code review

Skip it for local, easily reversible choices; a code comment is enough.

## How to add an ADR

1. Copy the template: `cp adr/template.md adr/NNNN-short-title.md`
   - `NNNN` = next unused number, zero-padded; numbers are never reused
   - `short-title` = kebab-case, verb-first (e.g. `0007-use-postgres-for-storage.md`)
2. Fill in the frontmatter, especially `status: proposed` and `scope`.
3. Open a PR with the ADR and add a row to the index above.
4. After review, set `status: accepted` and merge.

## Changing a decision

- **Never rewrite** the substance of an Accepted ADR. Typo fixes and broken links are fine.
- To change a decision, write a **new ADR** that supersedes the old one:
  - New ADR: `supersedes: [ADR-XXXX]`
  - Old ADR: `status: superseded`, `superseded_by: ADR-YYYY`
  - Update both rows in the index.

## Conventions

- One decision per ADR.
- Write decisions in the active voice: "We will…", not "It might be good to…".
- Implementation rules use **MUST / MUST NOT / SHOULD / MAY** ([RFC 2119](https://www.rfc-editor.org/rfc/rfc2119)).
- Prefer checkable rules (lint rule, test, grep) over prose.
- Link to concrete files and PRs in **References**.

## Files

```
adr/
├── README.md        # This file: index and process
├── template.md      # Template for new ADRs
└── NNNN-*.md        # Individual decision records
```

## Further reading

- [Michael Nygard: Documenting Architecture Decisions](https://cognitect.com/blog/2011/11/15/documenting-architecture-decisions)
- [adr.github.io](https://adr.github.io/)
