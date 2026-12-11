import { pipeline } from 'node:stream/promises';
import type { Request } from 'express';
import { OptionalJwtAuthGuard } from 'src/auth/guards/optional-jwt.guard';
import { GuardedUploadsService } from './guarded-uploads.service';
import { UploadSizeFilter } from './upload-validation';
import { UPLOAD_MAX_BYTES, UPLOAD_MIMES } from './upload-contract';
import { int4IdString } from '../note/profile-notes.contract';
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
  Param,
  Post,
  Res,
  Req,
  Header,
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
  constructor(
    private attachmentService: AttachmentService,
    private readonly uploads: GuardedUploadsService,
  ) {}
  @Get('files/:attachmentName')
  @UseGuards(OptionalJwtAuthGuard)
  @Header('Cache-Control', 'private, no-store')
  @Header('Vary', 'Cookie')
  async getFile(
    @Param('attachmentName', new ZodValidationPipe(attachmentNameParam))
    name: string,
    @Req() req: Request & { user?: { stakeKey: string } },
    @Res() res: Response,
  ) {
    return this.serve(name, req.user?.stakeKey, res);
  }

  @Get(':attachmentName')
  @UseGuards(OptionalJwtAuthGuard)
  @Header('Cache-Control', 'private, no-store')
  @Header('Vary', 'Cookie')
  async getAttachment(
    @Param('attachmentName', new ZodValidationPipe(attachmentNameParam))
    name: string,
    @Req() req: Request & { user?: { stakeKey: string } },
    @Res() res: Response,
  ) {
    return this.serve(name, req.user?.stakeKey, res);
  }

  private async serve(
    name: string,
    stakeKey: string | undefined,
    res: Response,
  ) {
    const file = await this.uploads.read(name, stakeKey);
    const allowed = UPLOAD_MIMES.includes(file.mediaType);
    res.setHeader(
      'Content-Type',
      allowed ? file.mediaType : 'application/octet-stream',
    );
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Vary', 'Cookie');
    res.setHeader('Content-Security-Policy', "sandbox; default-src 'none'");
    const disposition =
      allowed && file.mediaType !== 'application/pdf' ? 'inline' : 'attachment';
    const safeName = file.name
      .split('')
      .filter((char) => char.charCodeAt(0) >= 32 && char.charCodeAt(0) !== 127)
      .join('')
      .slice(0, 200);
    res.setHeader(
      'Content-Disposition',
      `${disposition}; filename="download"; filename*=UTF-8''${encodeURIComponent(safeName).replace(/['()*]/g, (c) => '%' + c.charCodeAt(0).toString(16))}`,
    );
    try {
      await pipeline(file.stream, res);
    } catch {
      if (!res.destroyed) res.destroy();
    }
  }

  @Post('add')
  @UseGuards(JwtAuthGuard)
  @UseFilters(UploadSizeFilter)
  @UseInterceptors(
    FileInterceptor('attachment', {
      limits: {
        fileSize: UPLOAD_MAX_BYTES,
        files: 1,
        fields: 10,
        fieldSize: 1024,
      },
    }),
  )
  async addAttachment(
    @UploadedFile() attachment: Express.Multer.File,
    @Body(new ZodValidationPipe(addAttachmentSchema)) input: AddAttachmentInput,
    @Req() req: Request & { user: { stakeKey: string } },
  ) {
    return this.uploads.upload(
      requireFile(attachment),
      req.user?.stakeKey,
      input,
    );
  }

  @Post('responses/:noteId')
  @UseGuards(JwtAuthGuard)
  @UseFilters(UploadSizeFilter)
  @UseInterceptors(
    FileInterceptor('attachment', {
      limits: {
        fileSize: UPLOAD_MAX_BYTES,
        files: 1,
        fields: 10,
        fieldSize: 1024,
      },
    }),
  )
  async addResponseImage(
    @Param('noteId', new ZodValidationPipe(int4IdString)) noteId: string,
    @UploadedFile() attachment: Express.Multer.File,
    @Body(new ZodValidationPipe(addAttachmentSchema))
    _input: AddAttachmentInput,
    @Req() req: Request & { user: { stakeKey: string } },
  ) {
    return this.uploads.upload(requireFile(attachment), req.user?.stakeKey, {
      kind: 'response',
      noteId: Number(noteId),
    });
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
