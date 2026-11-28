# @shopilot/api-types

**Generated. Do not edit `src/` by hand.**

`src/schema.ts` is produced from [`contracts/openapi.yaml`](../../contracts/openapi.yaml) by `openapi-typescript`. After changing the contract, run from the repo root:

```sh
pnpm gen:api
```

Use it with `openapi-fetch`:

```ts
import createClient from "openapi-fetch";
import type { paths } from "@shopilot/api-types";

const api = createClient<paths>({ baseUrl: "" });
```
