import { HomeDRepBand } from './HomeDRepBand';
import type { ReactNode } from 'react';
import { HomeLearning } from './HomeLearning';
import { HomeOpenActions } from './HomeOpenActions';
import './panels.css';

export function HomePanels({ activity }: { activity: ReactNode }) {
  return (
    <div className="home-panels">
      <HomeDRepBand />
      <HomeOpenActions />
      <div className="home-lower-columns gap-space-8 grid min-w-0">
        {activity}
        <HomeLearning />
      </div>
    </div>
  );
}
