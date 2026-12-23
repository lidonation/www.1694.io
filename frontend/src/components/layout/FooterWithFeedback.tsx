'use client';

import { FooterWithWallet } from './FooterWithWallet';
import { ProjectCard } from './ProjectCard';

export function FooterWithFeedback() {
  return (
    <FooterWithWallet
      showTranslationVolunteers
      contributions={{ feedback: <ProjectCard /> }}
    />
  );
}
