# RC1 compatibility decisions

The [P05 baseline](parity.md) and [recorded comparisons](../evidence/P05/parity.json) preserve the twelve differences. Their original outcomes remain visible. Postral keeps its own network defaults, identity and stricter filename rules. These are migration decisions. Device handoff, end-to-end video publishing and customer delivery still require separate acceptance.

## Mobile callback migration

For `mobile-callback`, a deployment must know which application receives an authorization code. The new default is `postral://auth/callback`. A client that registered only the earlier URI will miss that return.

1. Check the installed client's complete registered URI. On an existing, controlled deployment set `MOBILE_APP_SCHEME` to that exact URI, for example `postiz://auth/callback` **only if the intended installed app owns that registration**. Keep the identity provider's registered HTTPS callback pointing at the backend. The environment setting controls the second redirect.
2. Restart the backend. The [startup check](../apps/backend/src/mobile-callback.ts) rejects malformed destinations, credentials, plaintext HTTP, query strings and fragments. A setting such as `myapp` needs the complete URI including its scheme separator and return path. Omitting the setting selects Postral. Use a verified HTTPS app link when supported.
3. Inspect the 302 Location header on `GET /auth/oauth-mobile-callback?code=demo%20%2B&state=check%261` using synthetic values and redirects disabled. Expect the chosen URI followed by `?code=demo+%2B&state=check%261`. Verify state matching and return handling on each supported device before rollout. Never put real authorization codes in reports.
4. Migrate registrations and clients together. Keep separate backend configurations for incompatible client populations. Remove the override only after installed clients accept the new URI. Roll back by restoring the previous validated operator setting. No caller-supplied target, fallback app or double delivery is introduced.

The [redirect regression](../tools/check-migration.cjs) runs the current controller method and actual validation code. The paired P05 check also covers old and new defaults plus one identical explicit override. A successful 302 alone cannot prove native dispatch.

## API origin migration

For `sdk-base`, relying on the previous hosted origin could send a customer's API key and posts to a different operator. Existing `new Postral(key)` callers use the local development server at `http://localhost:3000`. The two-argument constructor continues to accept the existing explicit base. On hosted deployments migrate to the [configured factory](../apps/sdk/src/index.ts).

```ts
import { createConfiguredClient } from '@postral/node';

const client = createConfiguredClient(key);
const accounts = await client.integrations();
```

Set `POSTRAL_API_ORIGIN` in the calling process to your trusted HTTPS API base, including a reverse-proxy prefix when required. Do not append `/public/v1`. The factory also accepts an explicit second argument that takes precedence over the environment. It strips trailing slashes and rejects missing settings, embedded credentials, query strings, fragments and plaintext HTTP outside loopback. It never probes a fallback origin. Treat the base as trusted configuration and verify account identity with a read before enabling writes. To revert the client migration, supply the known deployment URL directly to the original constructor. Never forward an API key between operators.

The [loopback exercise](../tools/sdk-loopback.cjs) compares the imported constructor, retained explicit constructor and configured factory with a fresh recording receiver for each. Each client makes 16 local requests covering all five methods, data encoding, multipart bytes, deletion and revoked access. Invalid factory settings fail before dispatch. The receiver does not represent production account authorization.

## Remaining ten decisions

All rows use the named regression IDs in the [P05 comparison](../evidence/P05/parity.json). The seven video cases are filename tests. A successful extension check cannot establish media type, decode safety or upload acceptance.

| Evidence ID | Reason for divergence | Impact and migration |
| --- | --- | --- |
| `video-name` | A text filename containing mp4 is misleading. | Reject `mp4-not-video.txt`. Supply an actual MP4 with an appropriate name. |
| `video-host` | A hostname cannot identify an uploaded file. | Reject `https://example.mp4`. Include a path with a filename. |
| `video-stem` | An extension alone gives no usable filename. | Reject `.mp4`. Supply a nonempty stem. |
| `video-url-case` | Signed URLs may use uppercase extensions and a query. | Accept `clip.MP4?download=1`. Keep the signature intact. |
| `video-file-case` | Uppercase file extensions describe the same format. | Accept `a.MP4`. No rename required. |
| `video-query` | A query parameter cannot turn a PNG into a video. | Reject `a.png?format=mp4`. Provide the actual video object. |
| `video-folder` | A directory suffix does not determine its child's format. | Reject `folder.mp4/a.txt`. Check the last path segment. |
| `compose-spotlight` | A diagnostic service should require an operator's decision. | The default stack omits Spotlight. Select the diagnostics profile only for approved local debugging. |
| `cancel-brand` | Billing mail must identify the operator. | Update message snapshots and filtering rules to Postral. Recipient, end date, billing link and duplicate suppression stay covered. |
| `channel-brand` | A quota error must identify the current workspace product. | Match the HTTP status instead of the old display text. Capacity denial remains 400 and expired links remain 404. |

## Reproduce

Use the [engineering workflow](../.github/workflows/engineering.yml) with the application checks enabled. The pinned comparator uses only local synthetic inputs. The additional [migration check](../tools/check-migration.cjs) evaluates Compose configuration twice with an empty environment and synthetic settings. Default configuration has eight services. The diagnostics profile adds exactly Spotlight with a loopback port. No diagnostic image is downloaded or started by that check. Service startup and telemetry behavior are outside its evidence.

```sh
node tools/sdk-loopback.cjs
node tools/check-migration.cjs
```

These commands assume the locked workspace dependencies and Docker Compose plugin. The standalone comparison also requires the pinned reference tree and the dependencies described in [P05](parity.md).
