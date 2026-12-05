import type { PublishLogEntry } from '../types';

interface PublishLogsViewProps {
  logs: PublishLogEntry[];
}

const TRIGGER_LABELS: Record<PublishLogEntry['trigger'], string> = {
  auto_scheduler: 'Auto Scheduler',
  auto_on_approve: 'Auto on Approve',
  queue_runner: 'Queue Runner',
  manual: 'Manual Publish',
};

export function PublishLogsView({ logs }: PublishLogsViewProps) {
  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-slate-800/80 bg-[#101624] p-5">
        <h2 className="text-base font-semibold text-slate-50">
          Publishing & Auto-Post Audit Logs
        </h2>
        <p className="mt-1 text-xs text-slate-400">
          Every automated scheduler run, approval-triggered publish, and Meta Graph API response across your connected accounts is logged here.
        </p>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-800/80 bg-[#101624]">
        {logs.length === 0 ? (
          <div className="py-12 text-center text-sm text-slate-400">
            No publish executions recorded yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="py-3 px-4 font-medium">Timestamp</th>
                  <th className="py-3 px-4 font-medium">Account</th>
                  <th className="py-3 px-4 font-medium">Post</th>
                  <th className="py-3 px-4 font-medium">Channel</th>
                  <th className="py-3 px-4 font-medium">Trigger</th>
                  <th className="py-3 px-4 font-medium">Mode</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-4 font-medium">Details / Media IDs</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {logs.map((entry) => (
                  <tr key={entry.id} className="hover:bg-slate-800/30">
                    <td className="py-3 px-4 font-mono tabular-nums text-slate-400 whitespace-nowrap">
                      {new Date(entry.timestamp).toLocaleString('en-GB', {
                        day: 'numeric',
                        month: 'short',
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                      })}
                    </td>
                    <td className="py-3 px-4 text-indigo-300 font-medium whitespace-nowrap">
                      {entry.accountName || 'Account 1'}
                    </td>
                    <td className="py-3 px-4 font-medium text-slate-100 whitespace-nowrap">
                      Day {entry.dayNumber} · {entry.postTitle}
                    </td>
                    <td className="py-3 px-4 text-slate-300 whitespace-nowrap capitalize">
                      {entry.platform === 'both' ? 'IG + FB' : entry.platform}
                    </td>
                    <td className="py-3 px-4 text-slate-300 whitespace-nowrap">
                      {TRIGGER_LABELS[entry.trigger]}
                    </td>
                    <td className="py-3 px-4 text-slate-400 whitespace-nowrap">
                      {entry.mode === 'meta_live' ? 'Meta Live' : 'Sandbox'}
                    </td>
                    <td
                      className={`py-3 px-4 font-semibold whitespace-nowrap ${
                        entry.status === 'posted' ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {entry.status === 'posted' ? 'Posted' : 'Failed'}
                    </td>
                    <td className="py-3 px-4 text-slate-300 max-w-md">
                      <div>{entry.message}</div>
                      {(entry.instagramMediaId || entry.facebookPostId) && (
                        <div className="mt-1 font-mono text-[11px] text-slate-400">
                          {entry.instagramMediaId ? `IG: ${entry.instagramMediaId} ` : ''}
                          {entry.facebookPostId ? `FB: ${entry.facebookPostId}` : ''}
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
