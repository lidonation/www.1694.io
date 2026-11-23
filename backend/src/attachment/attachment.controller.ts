import {
  Body,
  Controller,
  Get,
  HttpStatus,
  Param,
  Post,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { AttachmentService } from './attachment.service';
import { Response } from 'express';
import { AttachmentTypeName } from 'src/entities/attachment.entity';
import { FileInterceptor } from '@nestjs/platform-express';

const mediaTypes: Record<AttachmentTypeName, string> = {
  [AttachmentTypeName.PNG]: 'image/png',
  [AttachmentTypeName.JPG]: 'image/jpeg',
  [AttachmentTypeName.GIF]: 'image/gif',
  [AttachmentTypeName.SVG]: 'image/svg+xml',
  [AttachmentTypeName.WEBP]: 'image/webp',
  [AttachmentTypeName.PDF]: 'application/pdf',
  [AttachmentTypeName.Link]: 'application/octet-stream',
};

@Controller('attachments')
export class AttachmentController {
  constructor(private attachmentService: AttachmentService) {}
  @Get(':attachmentName')
  async getAttachment(
    @Param('attachmentName') name: string,
    @Res() res: Response,
  ): Promise<Response> {
    const attachment =
      await this.attachmentService.getSingleAttachmentByName(name);
    if (!attachment) {
      return res
        .status(HttpStatus.NOT_FOUND)
        .json({ message: 'Attachment not found' });
    }
    res.setHeader('Content-Type', mediaTypes[attachment.attachmentType]);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (attachment.attachmentType === AttachmentTypeName.SVG) {
      // SVG uploads are untrusted documents when opened directly, not just images.
      res.setHeader(
        'Content-Security-Policy',
        "sandbox; default-src 'none'; style-src 'unsafe-inline'; img-src data:",
      );
    }
    res.setHeader('Content-Disposition', `inline; filename=${attachment.name}`);
    return res.send(attachment.url);
  }

  @Post('add')
  @UseInterceptors(FileInterceptor('attachment'))
  async addAttachment(
    @UploadedFile() attachment: Express.Multer.File,
    @Body('parentId') parentId: number,
    @Body('parentEntity') parentEntity: string,
  ) {
    return this.attachmentService.insertAttachment(
      attachment,
      attachment.mimetype,
      parentId,
      parentEntity,
    );
  }
  @Get('ipfs/:ipfsHash')
  async getAttachmentByIpfsHash(
    @Param('ipfsHash') ipfsHash: string,
    @Res() res: Response,
  ) {
    return this.attachmentService.getAttachmentFromIPFS(ipfsHash, res);
  }
  @Post('ipfs/add')
  @UseInterceptors(FileInterceptor('attachment'))
  async uploadAttachmentToIpfs(
    @UploadedFile()
    attachment: Express.Multer.File,
  ) {
    const attachmentFormData = new FormData();
    // Check if attachment is a File or has a buffer
    if (attachment instanceof File) {
      attachmentFormData.append('attachment', attachment, attachment.name);
    } else if (attachment.buffer) {
      // Convert buffer to Blob
      const blob = new Blob([attachment.buffer], { type: attachment.mimetype });
      attachmentFormData.append('attachment', blob, attachment.originalname);
    } else {
      throw new Error('Invalid attachment format');
    }
    return this.attachmentService.uploadAttachmentToIPFS(attachmentFormData);
  }
}
