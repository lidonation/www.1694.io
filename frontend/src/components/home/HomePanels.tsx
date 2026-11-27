import { HomeDRepBand } from './HomeDRepBand';
import { HomeActivity } from './HomeActivity';
import { HomeLearning } from './HomeLearning';
import './panels.css';

export function HomePanels() {
  return (
    <div className="home-panels">
      <HomeDRepBand />
      <div className="home-lower-columns gap-space-8 grid min-w-0">
        <HomeActivity />
        <HomeLearning />
      </div>
    </div>
  );
}
