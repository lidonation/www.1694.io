'use client';
import React, { useState } from 'react';
import {
  CheckCircleOutlined as CheckCircleOutline,
  CancelOutlined,
  GroupsOutlined,
  BalanceOutlined,
  HistoryEduOutlined,
  FiberManualRecord,
} from '@mui/icons-material';
import { TermTooltip } from '../atoms/term-tooltip';

const GovernanceExplorer = () => {
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  const data = [
    {
      actions: 'Motion of no-confidence',
      CC: { required: false, label: '-' },
      DReps: { required: true, label: '$P_1$' },
      SPOs: { required: true, label: '$Q_1$' },
      description:
        'A motion to revoke the power of the constitutional committee.',
    },
    {
      actions: 'Update committee threshold (normal state)',
      CC: { required: false, label: '-' },
      DReps: { required: true, label: '$P_{2a}$' },
      SPOs: { required: true, label: '$Q_{2a}$' },
      description:
        'Changes to the constitutional committee threshold during normal operations.',
    },
    {
      actions: 'Update committee threshold (no confidence)',
      CC: { required: false, label: '-' },
      DReps: { required: true, label: '$P_{2b}$' },
      SPOs: { required: true, label: '$Q_{2b}$' },
      description:
        'Changes to the CC threshold while in a state of no confidence.',
    },
    {
      actions: 'New Constitution or Guardrails Script',
      CC: { required: true, label: '✓' },
      DReps: { required: true, label: '$P_3$' },
      SPOs: { required: false, label: '-' },
      description: 'Modifications to the core rules or scripts of governance.',
    },
    {
      actions: 'Hard-Fork Initiation',
      CC: { required: true, label: '✓' },
      DReps: { required: true, label: '$P_4$' },
      SPOs: { required: true, label: '$Q_4$' },
      description: 'Coordinated network upgrade requiring full consensus.',
    },
    {
      actions: 'Protocol Parameter Changes (Economic)',
      CC: { required: true, label: '✓' },
      DReps: { required: true, label: '$P_{5a}$' },
      SPOs: { required: false, label: '-' },
      description: 'Updates to economic parameters like transaction fees.',
    },
    {
      actions: 'Protocol Parameter Changes (Economic)',
      CC: { required: true, label: '✓' },
      DReps: { required: true, label: '$P_{5b}$' },
      SPOs: { required: false, label: '-' },
      description: 'Additional economic parameters requiring ratification.',
    },
    {
      actions: 'Protocol Parameter Changes (Technical)',
      CC: { required: true, label: '✓' },
      DReps: { required: true, label: '$P_{5c}$' },
      SPOs: { required: false, label: '-' },
      description:
        'Updates to technical network settings and script execution.',
    },
    {
      actions: 'Protocol Parameter Changes (Governance)',
      CC: { required: true, label: '✓' },
      DReps: { required: true, label: '$P_{5d}$' },
      SPOs: { required: false, label: '-' },
      description: 'Changes to governance system parameters.',
    },
    {
      actions: 'Treasury Withdrawals',
      CC: { required: true, label: '✓' },
      DReps: { required: true, label: '$P_6$' },
      SPOs: { required: false, label: '-' },
      description: 'Transfer of funds from the treasury.',
    },
    {
      actions: 'Info',
      CC: { required: true, label: '✓' },
      DReps: { required: true, label: '$100$' },
      SPOs: { required: true, label: '$100$' },
      description: 'On-chain signals with no protocol effect (polling).',
    },
  ];

  return (
    <div className="w-full">
      <div className="gap-space-5 py-space-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3">
        {data.map((item, index) => (
          <div
            key={index}
            className={`group p-space-5 rounded-large relative overflow-hidden border bg-white shadow-sm transition-all duration-300 hover:-translate-y-1 hover:shadow-xl ${
              hoveredIndex === index
                ? 'border-primary-500 ring-primary-100 ring-2'
                : 'border-zinc-200'
            }`}
            onMouseEnter={() => setHoveredIndex(index)}
            onMouseLeave={() => setHoveredIndex(null)}
          >
            {/* Action Number & Icon */}
            <div className="mb-space-4 flex items-center justify-between">
              <span className="bg-primary-50 text-primary-600 rounded-pill flex h-8 w-8 items-center justify-center text-sm font-bold">
                {index + 1}
              </span>
              <HistoryEduOutlined className="group-hover:text-primary-400 text-zinc-300 transition-colors" />
            </div>

            {/* Action Title */}
            <h3 className="mb-space-2 min-h-[3rem] text-lg leading-tight font-bold text-zinc-900">
              {item.actions}
            </h3>

            {/* Ratifiers Visualization */}
            <div className="mt-space-5 gap-space-3 pt-space-4 flex items-center border-t border-zinc-50">
              <RatifierBadge
                label="CC"
                term="Constitutional Committee"
                info={item.CC}
                icon={<BalanceOutlined sx={{ fontSize: 16 }} />}
              />
              <RatifierBadge
                label="DReps"
                term="DRep"
                info={item.DReps}
                icon={<GroupsOutlined sx={{ fontSize: 16 }} />}
              />
              <RatifierBadge
                label="SPOs"
                term="SPO"
                info={item.SPOs}
                icon={<FiberManualRecord sx={{ fontSize: 16 }} />}
              />
            </div>

            {/* Tooltip Content (Optional overlay) */}
            <div
              className={`mt-space-4 text-xs text-zinc-500 transition-opacity duration-300 ${hoveredIndex === index ? 'opacity-100' : 'opacity-0'}`}
            >
              {item.description}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

interface RatifierBadgeProps {
  label: string;
  term: string;
  info: { required: boolean; label: string };
  icon: React.ReactNode;
}

const RatifierBadge = ({ label, term, info, icon }: RatifierBadgeProps) => {
  return (
    <div
      className={`p-space-2 rounded-medium flex flex-1 flex-col items-center transition-all ${
        info.required
          ? 'border border-violet-100 bg-violet-50 text-violet-700'
          : 'border border-transparent bg-zinc-50 text-zinc-400'
      }`}
    >
      <TermTooltip term={term}>
        <span className="mb-space-1 text-[10px] font-bold tracking-wider uppercase">
          {label}
        </span>
      </TermTooltip>
      <div className="gap-space-1 flex items-center font-mono text-sm leading-none">
        {info.required ? (
          <>
            <span className="font-bold italic underline decoration-dotted">
              {info.label.replace(/\$/g, '')}
            </span>
          </>
        ) : (
          <span className="text-zinc-300">-</span>
        )}
      </div>
    </div>
  );
};

export default GovernanceExplorer;
