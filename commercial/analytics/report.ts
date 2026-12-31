// Structural subset of the existing channel analytics response. No extra fetch.
type Metric = {
  label: string;
  data?: { date: string; total?: unknown }[];
  total?: unknown;
  average?: boolean;
  ratio?: boolean;
  aggregation?: 'latest' | 'sum' | 'average';
  breakdowns?: {
    label: string;
    values: { label: string; total?: unknown }[];
  }[];
};

export function sample(raw: unknown): number | null {
  // Do not manufacture a rounded count when the provider sends a count
  // outside the chart's exact integer range.
  if (typeof raw === 'number')
    return Math.abs(raw) <= Number.MAX_SAFE_INTEGER ? raw : null;
  if (typeof raw !== 'string') return null;
  const input = raw.trim();
  if (!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(input)) return null;
  const parsed = Number(input);
  if (parsed === 0 && /[1-9]/.test(input.split(/[eE]/)[0])) return null;
  return sample(parsed);
}

export function periodValue(metric: Metric): number | null {
  const points = metric.data ?? [];
  const reported = sample(metric.total);
  if (!points.length) return reported;
  const values = points
    .map((point) => sample(point.total))
    .filter((n): n is number => n !== null);
  // A null or empty point can have been coerced to zero in a cached aggregate.
  // Trust the provider total for complete series, including its rounding.
  if (!values.length) return null;
  if (values.length === points.length && reported !== null) return reported;
  if (metric.aggregation === 'latest')
    return sample(points[points.length - 1].total);
  const sum = values.reduce((a, b) => a + b, 0);
  return sample(
    metric.average || metric.aggregation === 'average'
      ? sum / values.length
      : sum
  );
}

export function chartSeries(points: NonNullable<Metric['data']>) {
  const data = points.map(({ date, total }) => ({
    date,
    value: sample(total),
  }));
  const observed = data.filter(
    (p): p is { date: string; value: number } => p.value !== null
  );
  const average = observed.length
    ? sample(observed.reduce((sum, p) => sum + p.value, 0) / observed.length)
    : null;
  const peak = observed.reduce<(typeof observed)[number] | undefined>(
    (best, p) => (!best || p.value > best.value ? p : best),
    undefined
  );
  return { points: data, average, peak };
}

const messages = {
  en: {
    csv: 'Download CSV',
    print: 'Print / Save PDF',
    title: 'Channel analytics',
    missing: 'Unavailable',
    partial: 'Partial',
    available: 'Reported',
    hint: 'Channel metrics only. A dash means unavailable. Partial totals use observed samples.',
    blocked: 'Allow a new window for the printable report and try again.',
    period: 'Period',
    point: 'Sample',
    split: 'Breakdown',
    count: 'Number',
    percent: '%',
    fields: [
      'Channel',
      'Days requested',
      'Metric',
      'Row',
      'Date or dimension',
      'Group',
      'Value',
      'Unit',
      'Availability',
    ],
  },
  ar: {
    csv: 'تنزيل CSV',
    print: 'طباعة أو حفظ PDF',
    title: 'تحليلات القناة',
    missing: 'غير متاح',
    partial: 'جزئي',
    available: 'متاح',
    hint: 'مقاييس القناة فقط. تشير الشرطة إلى قيمة غير متاحة. تُحسب المجاميع الجزئية من العينات المتاحة.',
    blocked: 'اسمح بفتح نافذة جديدة للتقرير ثم حاول مرة أخرى.',
    period: 'الفترة',
    point: 'عيّنة',
    split: 'تفصيل',
    count: 'عدد',
    percent: '٪',
    fields: [
      'القناة',
      'الأيام المطلوبة',
      'المقياس',
      'نوع الصف',
      'التاريخ أو البُعد',
      'المجموعة',
      'القيمة',
      'الوحدة',
      'التوافر',
    ],
  },
};

export function reportLabels(locale?: string) {
  return /^ar(?:[-_]|$)/i.test(locale ?? '') ? messages.ar : messages.en;
}
type Cell = string | number;
export function channelReport(
  channel: string,
  days: number,
  metrics: Metric[],
  locale?: string
) {
  const labels = reportLabels(locale);
  const rows: Cell[][] = [];
  for (const metric of metrics) {
    const append = (
      kind: string,
      when: string,
      group: string,
      raw: unknown,
      partial = false
    ) => {
      const split = kind === labels.split;
      const unit =
        !split && (metric.ratio || metric.average)
          ? labels.percent
          : labels.count;
      const n = sample(raw);
      const value =
        n !== null && metric.ratio && !split
          ? sample(Number((n * 100).toPrecision(15)))
          : n;
      rows.push([
        channel,
        days,
        metric.label,
        kind,
        when,
        group,
        value ?? '',
        unit,
        value === null
          ? labels.missing
          : partial
          ? labels.partial
          : labels.available,
      ]);
    };
    const data = metric.data ?? [];
    append(
      labels.period,
      '',
      '',
      periodValue(metric),
      data.some((p) => sample(p.total) === null)
    );
    for (const point of data) append(labels.point, point.date, '', point.total);
    for (const dimension of metric.breakdowns ?? []) {
      for (const item of dimension.values)
        append(labels.split, dimension.label, item.label, item.total);
    }
  }
  return { labels, rows, lang: labels === messages.ar ? 'ar' : 'en' };
}
type Report = ReturnType<typeof channelReport>;

// RFC 4180 quoting alone cannot prevent spreadsheet formula evaluation.
// Only validated numeric cells are emitted as numbers. Defang text after
// leading whitespace, direction marks and control characters, including full-width signs.
function csvCell(value: Cell) {
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  const text = String(value).replace(/\0/g, '');
  const prefix =
    /^[\s\p{Cc}\p{Cf}]*[=+\-@＝＋－＠]/u.test(text) || /^[\t\r\n]/.test(text)
      ? "'"
      : '';
  return '"' + prefix + text.replace(/"/g, '""') + '"';
}
export function csvText(report: Report) {
  return (
    '\uFEFF' +
    [report.labels.fields, ...report.rows]
      .map((row) => row.map(csvCell).join(','))
      .join('\r\n') +
    '\r\n'
  );
}

export function saveCsv(report: Report) {
  const url = URL.createObjectURL(
    new Blob([csvText(report)], { type: 'text/csv;charset=utf-8' })
  );
  try {
    const link = document.createElement('a');
    link.href = url;
    link.download =
      'postral-analytics-' + new Date().toISOString().slice(0, 10) + '.csv';
    document.body.appendChild(link);
    try {
      link.click();
    } finally {
      link.remove();
    }
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

// A standalone, local document avoids printing navigation or unrelated post text.
// Insert every channel name, metric label and sample as a text node.
export function printReport(report: Report) {
  const popup = window.open('', '_blank');
  if (!popup) return false;
  popup.opener = null;
  const doc = popup.document;
  doc.documentElement.lang = report.lang;
  doc.documentElement.dir = report.lang === 'ar' ? 'rtl' : 'ltr';
  doc.title = 'Postral · ' + report.labels.title;
  const css = doc.createElement('style');
  css.textContent =
    '@page{size:landscape;margin:12mm}body{font:14px/1.5 Arial,sans-serif;color:#123435;margin:2rem}table{border-collapse:collapse;width:100%;font-size:12px}th,td{padding:.4rem;text-align:start;border-bottom:1px solid #bbc8c8;overflow-wrap:anywhere;max-width:12rem}tr{break-inside:avoid}thead{display:table-header-group}button{padding:.6rem 1rem;margin-bottom:1rem}@media print{body{margin:0}button{display:none}}';
  doc.head.appendChild(css);
  const heading = doc.createElement('h1');
  heading.textContent = doc.title;
  const hint = doc.createElement('p');
  hint.textContent = report.labels.hint;
  const button = doc.createElement('button');
  button.textContent = report.labels.print;
  button.onclick = () => popup.print();
  const table = doc.createElement('table');
  const header = table.createTHead().insertRow();
  for (const name of report.labels.fields) {
    const th = doc.createElement('th');
    th.scope = 'col';
    th.textContent = name;
    header.appendChild(th);
  }
  const body = table.createTBody();
  for (const data of report.rows) {
    const row = body.insertRow();
    for (const value of data) {
      const cell = row.insertCell();
      cell.dir = 'auto';
      cell.textContent = value === '' ? '—' : String(value);
    }
  }
  doc.body.append(heading, hint, button, table);
  popup.print();
  return true;
}
