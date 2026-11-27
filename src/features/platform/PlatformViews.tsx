import { PageHeader, StatStrip } from '@/design-system/primitives';
import { formatDurationMs, formatRelativeTime } from '@/design-system/format';
import { useSessionLabels } from '@/features/sessions/useSessionLabels';
import { useNexusStore } from '@/stores/useNexusStore';

const compact = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });

export function UsageView() {
  const { sessions } = useNexusStore();
  const labelFor = useSessionLabels();

  const totalInput = sessions.reduce((acc, s) => acc + s.metrics.input_tokens, 0);
  const totalOutput = sessions.reduce((acc, s) => acc + s.metrics.output_tokens, 0);
  const totalCost = sessions.reduce((acc, s) => acc + s.metrics.cost_usd, 0);
  const totalTools = sessions.reduce((acc, s) => acc + s.metrics.tool_calls, 0);
  const totalDuration = sessions.reduce((acc, s) => acc + s.metrics.duration_ms, 0);
  const rows = [...sessions].sort((a, b) => b.started_at.localeCompare(a.started_at));

  return (
    <div className="h-full flex flex-col bg-[#0E0E12]">
      <PageHeader
        title="Usage"
        subtitle="Tokens, tool calls and cost reported locally by your installed agent CLIs."
        meta={`${sessions.length} session${sessions.length === 1 ? '' : 's'}`}
      />

      <div className="flex-1 overflow-y-auto overscroll-contain nx-ambient-canvas">
        <div className="max-w-6xl mx-auto px-8 py-7">
          <StatStrip
            items={[
              { label: 'Total Cost', value: `$${totalCost.toFixed(2)}` },
              { label: 'Input Tokens', value: compact.format(totalInput) },
              { label: 'Output Tokens', value: compact.format(totalOutput) },
              { label: 'Tool Calls', value: totalTools },
              { label: 'Agent Time', value: formatDurationMs(totalDuration) },
            ]}
          />

          <div className="mt-7 nx-surface rounded-[12px] overflow-hidden">
            <div className="px-5 py-3.5 border-b border-white/[0.08] bg-[#101015]">
              <h2 className="text-[13px] font-semibold tracking-[-0.015em] text-[#F4F4F6]">
                By session
              </h2>
            </div>
            {rows.length === 0 ? (
              <p className="px-5 py-12 text-center text-[12.5px] text-[#8E8E9C]">
                No agent sessions have run yet.
              </p>
            ) : (
              <table className="w-full text-[13px]">
                <thead>
                  <tr className="text-left text-[11.5px] text-[#8E8E9C] border-b border-white/[0.08] bg-[#101015]">
                    <th className="py-2.5 pl-5 pr-4 font-medium">Session</th>
                    <th className="py-2.5 pr-4 font-medium text-right">Input</th>
                    <th className="py-2.5 pr-4 font-medium text-right">Output</th>
                    <th className="py-2.5 pr-4 font-medium text-right">Tools</th>
                    <th className="py-2.5 pr-4 font-medium text-right">Time</th>
                    <th className="py-2.5 pr-5 font-medium text-right">Cost</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06] tabular-nums">
                  {rows.map((s) => {
                    const label = labelFor(s);
                    return (
                      <tr key={s.id} className="hover:bg-white/[0.035] transition-colors">
                        <td className="py-3 pl-5 pr-4">
                          <div className="text-[#F4F4F6] font-medium truncate max-w-[360px]">
                            {label.task ?? label.agent}
                          </div>
                          <div className="text-[11.5px] text-[#8E8E9C] mt-0.5">
                            {label.agent}
                            {s.model ? ` · ${s.model}` : ''} · {formatRelativeTime(s.started_at)}
                          </div>
                        </td>
                        <td className="py-3 pr-4 text-right text-[#B4B4C2] font-mono text-[12px]">
                          {compact.format(s.metrics.input_tokens)}
                        </td>
                        <td className="py-3 pr-4 text-right text-[#B4B4C2] font-mono text-[12px]">
                          {compact.format(s.metrics.output_tokens)}
                        </td>
                        <td className="py-3 pr-4 text-right text-[#B4B4C2] font-mono text-[12px]">
                          {s.metrics.tool_calls}
                        </td>
                        <td className="py-3 pr-4 text-right text-[#B4B4C2] font-mono text-[12px]">
                          {formatDurationMs(s.metrics.duration_ms)}
                        </td>
                        <td className="py-3 pr-5 text-right text-[#F4F4F6] font-mono font-semibold text-[12.5px]">
                          ${s.metrics.cost_usd.toFixed(2)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>

          <p className="mt-5 text-[11.5px] text-[#7F7F8E]">
            Reported by the agent CLIs themselves and stored locally in SQLite WAL. NEXUS never
            requires its own API key.
          </p>
        </div>
      </div>
    </div>
  );
}
