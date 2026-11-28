---
id: ADR-0000                     # Sequential number, never reused
title: "<Verb + object, e.g. Use PostgreSQL for primary storage>"
status: proposed                 # proposed | accepted | deprecated | superseded | rejected
date: YYYY-MM-DD
deciders: [<name>, <name>]
supersedes: []                   # e.g. [ADR-0003]
superseded_by: null              # e.g. ADR-0012
tags: [<backend>, <data>, <infra>]
scope:                           # Globs of affected files/modules, so agents know when this ADR applies
  - "src/db/**"
  - "src/services/**/repository.ts"
---

# ADR-0000: <Title>

## TL;DR
<!-- 1–3 sentences. Agents scanning many ADRs often read only this section. -->
We will <decision> because <main reason>. This applies to <scope>.

## Context
<!-- What problem are we solving, and why decide now? State facts only; no solution yet. -->
- Problem: <...>
- Current state: <what the system does today, which files/modules are involved>
- Forces / constraints: <performance, cost, deadlines, team skills, compliance...>
- Assumptions: <assumptions that, if wrong, mean this ADR must be revisited>

## Decision
<!-- Be decisive and use the active voice. Avoid "might", "could consider". -->
We will <...>.

### Implementation rules
<!-- The most important section for coding agents: concrete, checkable rules. -->
- **MUST**: <e.g. All DB access goes through `src/db/client.ts`>
- **MUST**: <...>
- **MUST NOT**: <e.g. Import `pg` directly outside `src/db/`>
- **SHOULD**: <e.g. Wrap multi-table writes in a transaction>
- **MAY**: <cases where flexibility is allowed>

### Code examples
<!-- Short correct/incorrect examples. Agents imitate these directly. -->
✅ Do:
```ts
// canonical pattern
```

❌ Don't:
```ts
// forbidden anti-pattern, with a short reason
```

## Alternatives considered
<!-- Critical: prevents agents from re-proposing options that were already rejected. -->
| Option | Pros | Cons | Why rejected |
|---|---|---|---|
| <A> | <...> | <...> | <...> |
| <B> | <...> | <...> | <...> |

## Consequences
- **Positive**: <...>
- **Negative / trade-offs accepted**: <...>
- **Follow-up work**: <tasks, migrations, tech debt created>

## Verification
<!-- How an agent (or CI) can check that code complies with this ADR. -->
- Lint / rule: <e.g. eslint `no-restricted-imports` for `pg`>
- Test: <e.g. `pnpm test src/db`>
- Quick check: `<e.g. grep -rn "from 'pg'" src --exclude-dir=db>` should return nothing

## Exceptions & escalation
<!-- When deviation is allowed, and when an agent must stop and ask a human. -->
- Allowed exceptions: <...>
- Ask a human before: <e.g. adding a second database, changing the schema of table X>

## Revisit when
<!-- Signals that this decision may be outdated. -->
- <e.g. Data exceeds 1 TB, or p95 latency exceeds 200 ms>

## References
- Related ADRs: <ADR-xxxx>
- Key files: <`src/db/client.ts`>
- Issues / PRs / docs: <link>

## Changelog
- YYYY-MM-DD: Proposed by <...>
- YYYY-MM-DD: Accepted
