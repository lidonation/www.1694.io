import { BudgetCommentUploads } from './budget-comment-uploads';
import { GuardedUploadsService } from './guarded-uploads.service';
import { PrivateUploadStore } from './private-upload.store';
import { UploadAccess } from './upload-access';
import { BlockfrostModule } from '../blockfrost/blockfrost.module';
import { Module } from '@nestjs/common';
import { AttachmentService } from './attachment.service';
import { AttachmentController } from './attachment.controller';
import { IpfsService } from 'src/ipfs/ipfs.service';

@Module({
  imports: [BlockfrostModule],
  exports: [GuardedUploadsService, UploadAccess, BudgetCommentUploads],
  controllers: [AttachmentController],
  providers: [
    AttachmentService,
    IpfsService,
    GuardedUploadsService,
    BudgetCommentUploads,
    PrivateUploadStore,
    UploadAccess,
  ],
})
export class AttachmentModule {}
