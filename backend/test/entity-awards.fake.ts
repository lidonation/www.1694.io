import { Module, type Type } from '@nestjs/common';
import { EntityAwardsService } from '../src/entity-registry/entity-awards.service';

/** Stands in for EntityAwardsModule, whose real one reads the chain and Catalyst Explorer. */
export function fakeEntityAwardsModule(
  awards: Partial<EntityAwardsService> = {},
): Type {
  @Module({
    providers: [{ provide: EntityAwardsService, useValue: awards }],
    exports: [EntityAwardsService],
  })
  class FakeEntityAwardsModule {}
  return FakeEntityAwardsModule;
}
