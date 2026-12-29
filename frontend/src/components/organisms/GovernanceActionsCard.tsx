'use client';
import React, { useEffect, useState } from 'react';
import GovernanceActionsTable from '../molecules/GovernanceActionsTable';
const GovernanceActionsCard = () => {
  return (
    <div className="drep_white_gradient py-space-6">
      <div className="base_container gap-space-6 py-space-6 lg:gap-space-8 flex grid-cols-2 flex-col lg:grid">
        <div className="gap-space-3 py-space-9 col-span-1 flex flex-col items-start justify-center">
          <div className="text-5xl font-bold lg:text-6xl">
            <p>Governance</p>
            <p>actions</p>
          </div>
          <p>
            There are currently seven defined types of governance actions
            registered DRep will be voting on.
          </p>
          <p>
            A governance action is an on-chain event that is triggered by a
            transaction and has a deadline after which it cannot be enacted.
          </p>
          <ul className="mb-space-2 ml-space-4 list-disc">
            <li>
              An action is said to be ratified when it gathers enough votes in
              its favor (through the rules and parameters that are detailed
              below).
            </li>
            <li>
              An action that fails to be ratified before its deadline is said to
              have expired.
            </li>
            <li>
              An action that has been ratified is said to be enacted once it has
              been activated on the network.
            </li>
          </ul>
        </div>
        <div className="table_container col-span-1 flex items-center justify-center">
          <GovernanceActionsTable />
        </div>
      </div>
    </div>
  );
};

export default GovernanceActionsCard;
