# Channel report

Open the retained Analytics screen, select a channel and choose a supported range. When channel metrics load, **Download CSV** and **Print / Save PDF** use the same in-memory response as the chart. The buttons and report labels follow the application’s English or Arabic locale. The print action opens a local document and invokes the browser print dialog. Select PDF there if the browser provides it.

The report includes the channel name, requested day count, metric, period value, dated samples and breakdowns returned by the provider. Ratios are converted to percentage points. Breakdown counts stay numeric. No extra provider requests, tokens, internal IDs, top-post text or media URLs are included. Treat exported account data as private.

A missing or invalid observation leaves a gap in the chart and an empty numeric CSV cell with an unavailable label. A real zero remains numeric. Partial sums and averages use observed samples only. A missing final observation makes a latest-value metric unavailable. A complete series retains the reported total and its rounding. The client cannot detect missing days omitted altogether by an upstream provider or recover missingness already converted to a literal zero. No date range is synthesized.

## Offline verification

Run from the repository root with the existing workspace dependencies and Node 22.24 or later.

```sh
node --experimental-strip-types --test commercial/analytics/report.test.mjs
```

Eight tests passed on Node 24.19.0 with synthetic values. They exercised the actual helpers, spreadsheet formula neutralization, quotes and newlines, English and Arabic labels, chart calculations, local blob download, blocked print windows and safe print DOM rendering with jsdom. TypeScript parsed the four touched components and a strict no-emit check passed for the helper. The [identity edits](../../tools/commercial-overlays/analytics.json) replayed byte-for-byte over the S01 transformation for all four files.

Live provider accuracy, a full frontend build, authenticated browser interaction and actual PDF output remain unverified. These checks provide partial evidence for CG16.
