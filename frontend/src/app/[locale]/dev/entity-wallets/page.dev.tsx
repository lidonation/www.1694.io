'use client';

import { EntityWalletsContent } from '@/components/entities/EntityWallets';

export default function EntityWalletsVerification() {
  return (
    <div className="base_container py-space-6">
      <h1 className="type-title-xl mb-space-6">
        Linked-wallet component verification
      </h1>
      <EntityWalletsContent slug="kijani-labs" name="Kijani Labs" />
    </div>
  );
}
