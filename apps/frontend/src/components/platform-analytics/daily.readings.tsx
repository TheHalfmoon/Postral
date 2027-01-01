import { useState } from 'react';
import { reportLabels, sample } from '../../../../../commercial/analytics/report';
import { AnalyticsMetric, formatMetric, metricTotal } from './analytics.metric';

const pageSize = 10;

// Keep provider calendar dates as strings. Parsing them as instants can
// change the displayed date on browsers outside the provider time zone.
export function DailyReadings({ metric, locale, channel }: {
  metric: AnalyticsMetric;
  locale: string;
  channel: string;
}) {
  const [page, selectPage] = useState(0);
  const labels = reportLabels(locale);
  const ar = locale?.startsWith('ar');
  const points = metric.data;
  const last = Math.ceil(points.length / pageSize) - 1;
  const current = Math.min(last, page);
  const start = current * pageSize;
  const partial = points.some(p => sample(p.total) === null);
  const previous = metric.previous;
  const amount = (n: number | null) => n === null ? labels.missing : formatMetric(n, metric, false);
  return (
    <details className="border border-newTableBorder rounded-[8px] p-[12px] text-[14px]"
      data-testid={`daily-${channel}-${points.length}`}>
      <summary className="cursor-pointer">
        {ar ? 'القيم اليومية' : 'Daily values'} · {metric.label} ·{' '}
        <bdi dir="ltr">{points[0].date} – {points[points.length - 1].date}</bdi>
      </summary>
      <p className="my-[8px]">
        {labels.period} · <strong>{amount(metricTotal(metric))}</strong>
        {partial && ` (${labels.partial})`}
      </p>
      {previous && (
        <p className="mb-[8px]">
          {ar ? 'الفترة السابقة' : 'Previous period'} ·{' '}
          <bdi dir="ltr">{previous.from} – {previous.to}</bdi> ·{' '}
          <strong>{amount(sample(previous.total))}</strong>
        </p>
      )}
      <table className="w-full">
        <thead><tr>
          <th className="text-start">{ar ? 'التاريخ' : 'Date'}</th>
          <th className="text-end">{metric.label}</th>
        </tr></thead>
        <tbody>
          {points.slice(start, start + pageSize).map((point, i) => (
            <tr key={start + i} className="border-t border-newTableBorder">
              <th scope="row" className="text-start font-normal"><bdi dir="ltr">{point.date}</bdi></th>
              <td className="text-end">{amount(sample(point.total))}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {last > 0 && (
        <div className="flex items-center justify-between mt-[8px]">
          <button type="button" className="p-[8px] disabled:opacity-50" disabled={!current}
            onClick={() => selectPage(current - 1)}>{ar ? 'السابق' : 'Previous'}</button>
          <bdi dir="ltr" aria-live="polite">{current + 1} / {last + 1}</bdi>
          <button type="button" className="p-[8px] disabled:opacity-50" disabled={current === last}
            onClick={() => selectPage(current + 1)}>{ar ? 'التالي' : 'Next'}</button>
        </div>
      )}
    </details>
  );
}
