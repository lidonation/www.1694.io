import { Module } from '@nestjs/common';
import { ProjectActivityController } from './project-activity.controller';

@Module({ controllers: [ProjectActivityController] })
export class ProjectActivityModule {}
