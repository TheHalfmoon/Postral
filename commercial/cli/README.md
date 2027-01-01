# Postral customer CLI

Use Node 22 or later. From the repository root run `npm pack ./commercial/cli --offline --ignore-scripts`. Install the resulting archive into a separate prefix with `npm install --prefix <directory> --offline --no-audit --ignore-scripts <archive>`. Run the installed `postral` binary under that prefix's node_modules/.bin. This package has no third-party dependencies.

Set POSTRAL_API_ORIGIN to the trusted backend origin (HTTPS or HTTP loopback). Supply POSTRAL_ACCESS_TOKEN from the invoking process's private secret environment. Never put it in shell history, a URL or a report. Prefer a revocable OAuth authorization. Clear access after use.

- `postral channels` returns the connected channel identifiers and disabled flags.
- `postral analytics CHANNEL_ID 7` reads channel metrics for 1, 7, 30 or 90 days. An empty list means there were no readings available. It does not establish zero activity.
- `postral posts 2030-02-03T00:00:00Z 2030-02-04T00:00:00Z` reads the selected UTC window.
- `postral clips 1` lists the first page of clipping jobs. `postral clip JOB_ID` reads the progress, output links and failure state for one job. These commands cannot start a paid job.
- `postral connected` checks API authorization. This does not check the health of a social provider.
- `postral me` identifies the workspace and consenting user. Workspace keys can return a null user.
- `postral groups` lists channel groups in the authorized workspace.
- `postral media 1` lists the first media page. `postral media-status ID` checks an upload before reuse.
- `postral upload image.png` stores a PNG in the authorized account.
- `postral draft CHANNEL_ID threads 2030-02-03T08:15:00Z` reads draft text from standard input. Review in the workspace. It cannot schedule or publish.

Exit 3 indicates denied access. Other nonzero results require inspection before resubmission. A lost response does not establish that a write failed. The CLI refuses redirects. It never prints provider failure bodies. Treat successful JSON output as private customer data.

### Read channel requirements and delivery status

After `postral channels`, use `postral settings CHANNEL_ID` for rules, maximum length, provider fields and tools. Read the first page of workspace alerts with `postral notifications 0`. Increase the zero-based page while `hasMore` is true. Keep output private.

For an existing post, `postral missing POST_ID` returns candidate links when available. It never chooses a match. `postral post-analytics POST_ID 7` reads the last seven days for that post. Valid windows are 1, 7, 30 and 90 days. Empty results cannot establish that an audience metric is zero.
