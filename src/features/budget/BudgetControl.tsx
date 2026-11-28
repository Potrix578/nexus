import { useEffect, useId, useState } from 'react';

import { cn } from '@/design-system/cn';
import { useNexusStore } from '@/stores/useNexusStore';
import { missionSpend, useMissionBudgets } from '@/features/budget/missionBudget';

/** Toolbar field: spending limit for one mission, with what its agents have spent so far. */
export function BudgetControl({ missionId }: { missionId: string }) {
  const id = useId();
  const sessions = useNexusStore((s) => s.sessions);
  const limit = useMissionBudgets((s) => s.budgets[missionId]);
  const setBudget = useMissionBudgets((s) => s.setBudget);
  const [text, setText] = useState(limit ? String(limit) : '');
  useEffect(() => setText(limit ? String(limit) : ''), [limit]);

  const spent = missionSpend(sessions, missionId);
  const near = limit ? spent / limit >= 0.8 : false;

  const commit = () => {
    const value = Number.parseFloat(text.replace(',', '.'));
    setBudget(missionId, Number.isFinite(value) && value > 0 ? value : null);
  };

  return (
    <div className="flex items-center gap-2">
      <label htmlFor={id} className="text-[11px] text-[#8A8A8A]">
        Budget
      </label>
      <div className="relative">
        <span className="absolute left-2 top-1/2 -translate-y-1/2 text-[11.5px] text-[#8A8A8A]">
          $
        </span>
        <input
          id={id}
          inputMode="decimal"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              commit();
              (e.target as HTMLInputElement).blur();
            }
          }}
          placeholder="none"
          aria-describedby={`${id}-spent`}
          className="w-[72px] h-7 pl-5 pr-2 rounded-[7px] bg-[#0A0A0D] border border-white/[0.12] text-[12px] text-[#F4F4F6] tabular-nums placeholder:text-[#7A7A7A] focus:outline-none focus:border-white/55 focus:ring-2 focus:ring-white/[0.12]"
        />
      </div>
      <span
        id={`${id}-spent`}
        className={cn('text-[11px] tabular-nums', near ? 'text-[#FCA5A5]' : 'text-[#8A8A8A]')}
      >
        ${spent.toFixed(2)} spent
      </span>
    </div>
  );
}
