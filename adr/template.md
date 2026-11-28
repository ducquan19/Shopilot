---
id: ADR-NNNN
title: "<Decision in one imperative sentence>"
status: proposed            # proposed | accepted | superseded | rejected
date: YYYY-MM-DD
deciders: [<name>]
supersedes: []              # e.g. [ADR-0003]
superseded_by: null
tags: [<area>, <area>]
scope:                      # globs of files this decision governs; agents match these against the files they change
  - "<path/glob/**>"
---

# ADR-NNNN: <Title>

## TL;DR
<2–3 sentences: what was decided, the main reason, what it applies to.>

## Context
- <Facts, constraints and requirements that force a decision. Link to specs/contracts.>

## Decision
1. <What we will do, concretely.>

### Implementation rules
- **MUST**: <rule an agent can check>
- **MUST NOT**: <forbidden practice>
- **SHOULD**: <strong default; deviations explained in the PR>

### Code examples
✅ Do:
```
<minimal correct example>
```

❌ Don't:
```
<minimal wrong example, with a comment on why>
```

## Alternatives considered
| Option | Why rejected |
|---|---|
| <option> | <reason> |

## Consequences
- **Positive**: <...>
- **Negative**: <...>
- **Follow-up**: <tasks or spec updates this decision creates>

## Verification
- <Command or check proving the rules are followed, e.g. a test or a grep that must return nothing.>

## Exceptions & escalation
- Ask a human before: <changes that need approval>

## Revisit when
- <Measurable trigger for reconsidering this decision.>

## References
- <specs/…, contracts/…, docs/…, other ADRs>

## Changelog
- YYYY-MM-DD: Proposed by <name>
