# User Roles

The MVP has **one workspace per account** and no member-invite feature. All permissions are tied to the workspace the user owns.

## Roles

| Role | Code | Who | How they get in |
|---|---|---|---|
| Guest | `guest` | Not signed in | Visits the home page |
| Trial user | `demo` | Judges, anyone wanting a quick look | Clicks "Try it now" or signs in with the demo account listed in the user guide |
| Business owner | `owner` | Main user | Signs up with email + password |
| System admin | `system` | Development team | No UI; works through scripts and logs |

## Rules by role

**Guest**
- Can only see the home, sign-up, and sign-in pages.
- Cannot access data or the chatbot.

**Trial user**
- Each click on "Try it now" creates a **temporary workspace copied from the sample dataset**. Every trial user has their own data and does not affect others.
- The fixed demo account (listed in the submission user-guide PDF) also gets a new temporary workspace on each sign-in.
- Has the same permissions as a Business owner, including uploading their own files.
- A temporary workspace is deleted automatically after **7 days** of inactivity.
- A top banner always says "You are using sample data", with a "Sign up to save your data" button.

**Business owner**
- Full control of their own workspace: upload, view, and delete data; confirm columns and merge products; use the chatbot, overview, and recommendations; delete the workspace.
- A newly created workspace is empty. The first screen guides the user to upload files and offers "Use sample data".

**System admin**
- Runs the evaluation set, reviews error logs and response times, and deletes expired temporary workspaces.
- **Does not read the data** in users' workspaces, except the sample and demo workspaces.

## Permission matrix

| Action | guest | demo | owner |
|---|:-:|:-:|:-:|
| View home page | ✓ | ✓ | ✓ |
| Upload data | | ✓ | ✓ |
| Confirm columns, merge products | | ✓ | ✓ |
| View imported tables | | ✓ | ✓ |
| Delete an import batch | | ✓ | ✓ |
| Data Q&A chatbot | | ✓ | ✓ |
| View overview, recommendations | | ✓ | ✓ |
| Give feedback on recommendations | | ✓ | ✓ |
| Delete workspace | | ✓ (temporary) | ✓ |
| Data kept long-term | | ✗ (7 days) | ✓ |

## General access rules

- Every data operation is limited to the current user's workspace. The system enforces this itself and does not rely on LLM-generated SQL.
- Sessions expire after 7 days. Signing out ends the session immediately.
- The MVP has no password reset, email verification, or social sign-in.
