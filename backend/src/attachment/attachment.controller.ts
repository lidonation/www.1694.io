import { JwtAuthGuard } from 'src/auth/guards/jwt.guard';
import { PROFILE_LIMITS } from 'src/common/profile-limits';
import {
  profileImageSchema,
  profileImageMime,
  ProfileImageSizeFilter,
} from './profile-image';
import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpStatus,
  Param,
  Post,
  Res,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
  UseGuards,
  UseFilters,
} from '@nestjs/common';
import { AttachmentService } from './attachment.service';
import { Response } from 'express';
import { FileInterceptor } from '@nestjs/platform-express';
import { ZodValidationPipe } from 'src/common/validation';
import { addAttachmentSchema, attachmentNameParam } from './attachment.schemas';
import type { AddAttachmentInput } from './attachment.schemas';

const requireFile = (attachment?: Express.Multer.File) => {
  if (!attachment) {
    throw new BadRequestException({
      statusCode: 400,
      error: 'Bad Request',
      message: 'Invalid request body: attachment: a file is required',
      issues: [
        {
          location: 'body',
          path: 'attachment',
          code: 'invalid_type',
          message: 'A file is required',
        },
      ],
    });
  }
  return attachment;
};

@Controller('attachments')
export class AttachmentController {
  constructor(private attachmentService: AttachmentService) {}
  @Get(':attachmentName')
  async getAttachment(
    @Param('attachmentName', new ZodValidationPipe(attachmentNameParam))
    name: string,
    @Res() res: Response,
  ): Promise<StreamableFile | any> {
    //pipe the attachment
    const attachment =
      await this.attachmentService.getSingleAttachmentByName(name);
    if (!attachment) {
      return res
        .status(HttpStatus.NOT_FOUND)
        .json({ message: 'Attachment not found' });
    }
    res.setHeader('Content-Type', attachment.attachmentType);
    //set inline for images, otherwise download eg pdf
    // if (attachment.attachmentType.includes('pdf')) {
    //   res.setHeader(
    //     'Content-Disposition',
    //     `attachment; filename=${attachment.name}`,
    //   );
    // } else {
    // }
    res.setHeader('Content-Disposition', `inline; filename=${attachment.name}`);
    return res.send(attachment.url);
  }

  @Post('add')
  @UseInterceptors(FileInterceptor('attachment'))
  async addAttachment(
    @UploadedFile() attachment: Express.Multer.File,
    @Body(new ZodValidationPipe(addAttachmentSchema))
    { parentId, parentEntity }: AddAttachmentInput,
  ) {
    const file = requireFile(attachment);
    return this.attachmentService.insertAttachment(
      file,
      file.mimetype,
      parentId,
      parentEntity,
    );
  }
  @Get('ipfs/:ipfsHash')
  async getAttachmentByIpfsHash(
    @Param('ipfsHash', new ZodValidationPipe(attachmentNameParam))
    ipfsHash: string,
    @Res() res: Response,
  ) {
    return this.attachmentService.getAttachmentFromIPFS(ipfsHash, res);
  }
  @Post('ipfs/add')
  @UseGuards(JwtAuthGuard)
  @UseFilters(ProfileImageSizeFilter)
  @UseInterceptors(
    FileInterceptor('attachment', {
      limits: { fileSize: PROFILE_LIMITS.imageBytes, files: 1 },
    }),
  )
  async uploadAttachmentToIpfs(@UploadedFile() upload: Express.Multer.File) {
    const attachment = new ZodValidationPipe(profileImageSchema).transform(
      requireFile(upload),
      {
        type: 'body',
        data: 'attachment',
        metatype: Object,
      },
    );
    const attachmentFormData = new FormData();
    const blob = new Blob([new Uint8Array(attachment.buffer)], {
      type: profileImageMime(attachment.buffer),
    });
    attachmentFormData.append('attachment', blob, attachment.originalname);
    return this.attachmentService.uploadAttachmentToIPFS(attachmentFormData);
  }
}
