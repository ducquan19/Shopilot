# Product Vision

> Every small business owner gets their own "data analyst": ask in everyday Vietnamese, get answers that are correct to the last đồng, and get suggestions on what to do next.

## Problem

SME owners and small online sellers **have data but no one to analyze it**:
- Data is scattered across many files (Excel, CSV, SQL), and each source has its own structure and column names.
- To find out *"How much revenue did we make last month, and how much more than February?"*, they have to open several files, filter, and add up numbers by hand. It is slow and error-prone.
- Strategic questions (*"What should I stock up on for Tết?"*, *"Which products are declining?"*) are usually decided by gut feeling.

## Users

Owners of SMEs or small sellers who run the business themselves, sell on one or more channels (e-commerce marketplaces, social media, website, physical store), and have no accountant or analyst. They use Excel at a basic level and are comfortable with phones and the web.

**Not served:** businesses that already have a data/BI team; accounting, tax, or e-invoicing needs.

## Solution

A web app where users upload Excel/CSV/SQL files with **any structure**. Shopilot understands the data, merges the sources, and then provides:

1. **Data Q&A chatbot (main feature):** answers Vietnamese questions about the business, with tables/charts and a "show calculation" view for verification.
2. **Business overview:** key metrics and trends, available right after data is uploaded.
3. **Strategy recommendations:** proactively detects problems and opportunities and proposes concrete actions backed by data.

## Differentiation

| Compared with | Where Shopilot is better |
|---|---|
| Uploading files to ChatGPT/Gemini | Numbers are computed by queries, verifiable, and consistent across questions; data is stored and merged across sources |
| Excel, Copilot in Excel | No formulas needed; merges many files and channels |
| Marketplace built-in reports | All channels in one place; any question can be asked |
| BI tools | No one needed to build dashboards; upload a file and start |

## Product principles

1. **Code computes, AI explains.** Every number comes from a query. The LLM never makes up numbers.
2. **Transparency.** Always state the time period, metric definition, and the columns and tables used.
3. **No guessing.** When data is missing, say "not found" or "no data yet".
4. **The user decides.** Shopilot suggests with reasons and never acts on the user's behalf.
5. **Data belongs to the user.** No marketplace or bank passwords needed; full raw data is never sent to the LLM; everything can be deleted.
6. **Usable in 2 minutes.** A "try it" button with sample data, no sign-up required.

## Goals and metrics

| Metric | Target |
|---|---|
| Chatbot accuracy on the internal evaluation set (≥ 50 questions) | ≥ 90% |
| Compared with uploading the same files to ChatGPT, same question set | Higher, with concrete numbers for the slides |
| Time from clicking "Try it" to the first answer | < 2 minutes |
| Time to answer one question (p90) | < 10 seconds |
| Errors while judges try the product | 0 errors that block the main flow |

## Potential impact

Millions of household businesses and online sellers in Vietnam have no analytics tools. Serving cost is low because tabular data is computed with SQL. Expansion path: from asking about numbers → business plans → cash flow and capital needs, a bridge to financial services for sellers.

## Related documents

`domains.md` (terminology, business rules) · `user-roles.md` (roles, permissions) · `features.md` (feature list, acceptance criteria).
