import type { PostItem } from '../types';

interface MetricsBarProps {
  posts: PostItem[];
  maxPostsCapacity: number;
}

export function MetricsBar({ posts, maxPostsCapacity }: MetricsBarProps) {
  const total = posts.length;
  const posted = posts.filter((p) => p.status === 'posted').length;
  const approved = posts.filter((p) => p.status === 'approved').length;
  const pending = posts.filter((p) => p.status === 'pending_approval').length;
  const failed = posts.filter((p) => p.status === 'failed').length;

  const postedPct = total > 0 ? (posted / total) * 100 : 0;
  const approvedPct = total > 0 ? (approved / total) * 100 : 0;

  const metrics = [
    {
      label: `Uploaded Posts (Max ${maxPostsCapacity})`,
      value: `${total}/${maxPostsCapacity}`,
      valueClass: 'text-slate-50',
    },
    { label: 'Posted Live', value: posted, valueClass: 'text-emerald-400' },
    { label: 'Approved Queue', value: approved, valueClass: 'text-sky-400' },
    { label: 'Pending Approval', value: pending, valueClass: 'text-amber-400' },
    { label: 'Failed', value: failed, valueClass: 'text-rose-400' },
  ];

  return (
    <section aria-label="Campaign progress summary" className="space-y-3">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {metrics.map((metric) => (
          <div
            key={metric.label}
            className="rounded-xl border border-slate-800/80 bg-[#101624] px-4 py-3.5"
          >
            <div className={`font-mono text-2xl font-semibold tabular-nums ${metric.valueClass}`}>
              {metric.value}
            </div>
            <div className="mt-1 text-xs font-medium text-slate-400">{metric.label}</div>
          </div>
        ))}
      </div>

      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800/90 flex">
        <div
          className="h-full bg-emerald-500 transition-all duration-300"
          style={{ width: `${postedPct}%` }}
          title={`${posted} posted`}
        />
        <div
          className="h-full bg-sky-500 transition-all duration-300"
          style={{ width: `${approvedPct}%` }}
          title={`${approved} approved`}
        />
      </div>
    </section>
  );
}
