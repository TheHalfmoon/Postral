# Offline provider contracts

These 439 scenarios execute selected TypeScript methods from eighteen provider adapters. All response bodies, status codes, identifiers, timestamps and SDK exchanges are synthetic. No publishing account is connected. The results establish local behavior only. They do not qualify a provider, a production workflow, a sandbox or a live delivery.

## Qualification prerequisites

The [channel register](../../docs/commercial/channels.json) lists the account, destination and connection requirements for all 36 acquired adapters. Look up each identifier in the [source inventory](../../docs/master-plan-v1/providers.json) for the configuration field names, declared scopes and source lines. A declaration may be inherited or unused. Check the actual access grant, current provider rules and availability of a no-cost sandbox before connecting. No sandbox or live account has been qualified. Keep credentials outside the repository and exclude public publication from testing.

## Replay

Run from the repository root with Node 22 or newer and the existing workspace dependencies.

```sh
node commercial/providers/check.cjs --check
```

After an intentional source change, inspect the affected scenarios and refresh the evidence with `node commercial/providers/check.cjs --write`. Run `--check` again and review the diff. The default command checks without writing. Either mode fails on assertion errors, missing members, unexpected fetch counts, unconsumed replies or host fetch attempts.

[Evidence](evidence.json) is keyed by provider identifier. It records scenario names, in-memory HTTP call counts, the selected member list and SHA-256 digests of the TypeScript inputs after LF normalization. A zero call count can mean the operation reached a stubbed SDK method or stopped before an HTTP request. The file contains no request bodies, response bodies, accounts, tokens, timestamps from a real run or live performance measurements.

## Coverage

| Provider | Scenarios | Operations exercised |
| --- | ---: | --- |
| `dribbble` | 17 | Reconnect, form exchange, no redirects, required scopes, identity validation, shot receipt parsing and asynchronous confirmation |
| `gmb` | 45 | Account and location discovery, reconnection, standard posts, events, offers, location-bound receipts, errors and daily location metrics |
| `facebook` | 20 | Feed, album, video and story receipts, lost acknowledgements, preset rejection, rate limits and measured counts |
| `threads` | 13 | Text and mixed carousel requests, disclosure, readiness, publication, ambiguous recovery, expired containers and grants, unavailable links, account and post insights |
| `linkedin` | 8 | Personal author, prepare and confirm state transitions, Rest.li headers and payload, single-create behavior, rejected and missing receipts, media polling |
| `linkedin-page` | 14 | Organization author, page selection, shared creation checks, UGC and share statistics, social actions, daily account counts and ratios |
| `mastodon` | 13 | Instance routes, media polling, status forms, stable keys across retries, missing receipts, public status counts |
| `bluesky` | 11 | Agent payloads, reply root and parent, preparation recovery, unknown outcomes, video job states and public AppView metrics |
| `telegram` | 9 | Text formatting, public and private receipts, reply routing, photos, videos, documents, grouped albums, missing message IDs and SDK failures |
| `reddit` | 24 | Text and link submissions, flair, media acknowledgements, listing recovery, legacy interruption, comments and post statistics |
| `instagram` | 29 | Signed media, carousel, Reel and story handling, ambiguous receipts and measured insights |
| `x` | 35 | Tweets, articles, replies, upload chunks, receipt checks, bounded pagination and incomplete analytics |
| `youtube` | 34 | Single MP4, resumable sessions, offsets, lost responses, thumbnail processing and reported metrics |
| `discord` | 33 | Guild and destination checks, media, replies, thread binding, missing or inconsistent receipts and bounded retries. Forum creation remains unsupported. |
| `pinterest` | 27 | Pin intent and account checks, upload registration, video processing, publication and bounded report dates |
| `tiktok` | 41 | Video chunks, photo requests, status polling, moderation, refresh, public receipts and observed counters |
| `slack` | 41 | Channel join, ordered image blocks, threaded replies, permalink lookup, scope limits, API refusals and lost acknowledgement |
| `devto` | 25 | Personal and organization articles, canonical URL rejection, lifetime counts, bookmarks, missing and unavailable measurements |

## Slack and Dev.to

[Slack and Dev.to](slack-devto.cjs) exercise retained request construction and response handling in memory. In Slack a successful HTTP response can carry a rejected message. The suite checks that rejection before permalink lookup. A missing permalink after an acknowledged message leaves the timestamp available for reconciliation. A lost response requires checking the remote channel before any retry. Dev.to totals are lifetime observations dated at collection. The reaction count excludes bookmarks. Malformed receipts and interrupted writes now fail with a non-retryable provider error. Slack requires an acknowledged timestamp for the requested channel on both messages and replies. Dev.to requires a positive numeric article ID and an HTTPS article link on dev.to, and rejects conflicting author, organization or publication data. Explicit authorization refusals remain separate. These tests cannot establish durable recovery after a worker interruption or verify that a remote object exists.

## Google Business Profile

[Google Business Profile](gmb.cjs) exercises account and location pagination, including failures during photo lookup. The harness removes the dashboard decorator before executing the discovery method. Creation requires a local post resource under the requested account and location. A missing or malformed optional link falls back to the business location. A receipt alone cannot establish public visibility. Check the location before retrying an ambiguous submission. Performance data covers the whole location. The [Google Performance v1 schema](https://businessprofileperformance.googleapis.com/$discovery/rest?version=v1) defines an omitted value on a dated row as zero. An absent row or malformed count remains unavailable. Daily windows include both endpoints. The adapter returns no individual post metrics.

## Method

[adapters.cjs](adapters.cjs) reads the checked-in classes and helper declarations using the TypeScript syntax tree. It transpiles the selected original methods and preserves inheritance, including the shared HTTP implementation and LinkedIn Page's use of the personal provider. [check.cjs](check.cjs) calls those methods directly and checks the requests and their returned values or exceptions. Pending state is serialized between selected transitions.

Each scenario starts with a fresh VM context. It exposes an in-memory queue in place of fetch, a fixed UTC clock, immediate recorded delays, local helper functions and narrow SDK substitutes. The fixture supplies synthetic exception types, URL and form handling, heartbeat recording and an inert dispatcher. It checks that heartbeat details exclude query strings. Module loading, process access, dynamic code generation and WebSocket are unavailable to the extracted methods. The host fetch fallback throws. Run this harness only against reviewed repository code. Node's VM is not a security boundary for untrusted code.

The harness skips provider constructors, application imports, decorators and SDK implementations. It does not start Nest, Temporal, a database or background workers. It does not exercise OAuth, real scope grants, storage, binary uploads, SDK networking, facet resolution, dispatcher security, production retry scheduling, actual rate limits, historical comparisons or the accuracy of provider counts. It does not type-check the application.

## Regression expectations

- [Dribbble](../../tools/commercial-overlays/dribbble.json) returns no refresh token. A reconnect request must make zero outbound calls. The token request uses a form body. Neither request can follow redirects. A failed request must omit the authorization data from the error. A 202 response requires a matching published shot and author. The multipart filename excludes source grants. The upload and confirmation tests use an in-memory HTTP client.
- [Facebook](../../tools/commercial-overlays/facebook.json) requires a receipt tied to the requested page for feed posts. The preset fallback needs an explicit field rejection. Missing acknowledgements and invalid receipts require reconciliation before another write.
- A single unkeyed LinkedIn create must not issue repeated POSTs on an ambiguous failure. The original shared transport made four identical requests after repeated HTTP 500 replies. Read retries and Mastodon’s keyed status retries remain covered. This does not establish exactly-once delivery across worker restarts.
- LinkedIn, Mastodon and Threads require an identifier before reporting a completed create. A published Threads container with no post receipt requires account reconciliation. Its container ID cannot be used as the post ID.
- A measured zero stays visible. Missing measurements and unsupported percentage comparisons are omitted on the covered paths. LinkedIn Page uses social actions only for fields missing from share statistics. Public Mastodon and Bluesky samples must match the requested post.
- The shared analytics interface and both analytics chat projections allow an absent percentage change. The frontend already accepts that field as optional. Provider scenarios check the adapter output. End-to-end chat and frontend rendering remain outside this suite.

The corresponding reviewed source replacements are in [provider.json](../../tools/commercial-overlays/provider.json).

## Instagram and Reddit

- [Instagram](instagram.cjs) exercises signed media URLs, photos, reels, story sequences, carousel processing, analytics and conflicting or absent receipts. Never infer publication identity from the newest item on an account. A published container without a media ID requires reconciliation, including the last story in a sequence.
- [Reddit](reddit.cjs) checks ordered submissions, flair, media acknowledgement, listing recovery, comments, rate refusal and analytics. A websocket acknowledgement is insufficient evidence of publication. A missing, ambiguous or unavailable listing after an interrupted write cannot authorize automatic resubmission. The legacy blocking activity must also stop if a response is lost or access expires after an earlier destination succeeded. Review the account before retrying.
- The [Instagram](../../tools/commercial-overlays/instagram.json) and [Reddit](../../tools/commercial-overlays/reddit.json) patches replay against the pinned source. These tests exercise adapter methods. They do not cover a worker crash between individual platform writes, vendor permissions or real media processing.

## X and YouTube

[X](x.cjs) uses synthetic HTTP and SDK responses. It does not qualify OAuth signing, file storage or the cost of live timeline requests. [YouTube](youtube.cjs) checks the upload origin before transferring any bytes, verifies resumable offsets and binds returned measurements to the requested video. An upload acknowledgement alone does not establish successful processing or public visibility. Both suites use in-memory media and local clocks. Neither runs a real provider SDK.

The retained analytics service now labels prior daily totals with the measured date range and rejects empty samples, non-finite totals and an unavailable latest value. The [period tests](../analytics/report.test.mjs) compare the service with fixed dates, missing data and genuine zeroes. Cached results use a separate key to avoid serving the previous calculation.

## Pinterest and TikTok

[Pinterest](pinterest.cjs) checks a verified account and witnessed creation attempt before creating a pin. Its video processing tests use synthetic responses. [TikTok](tiktok.cjs) restricts chunk uploads to approved HTTPS hostnames and rejects redirects. A pending moderation result or a private inbox upload cannot establish a public post receipt. The tests use synthetic range markers and credentials, with no file transfers or platform login.
