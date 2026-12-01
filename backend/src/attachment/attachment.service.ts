import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { IPFSResponse } from 'src/common/types';
import { Response } from 'express';
import { AttachmentRepository } from 'src/repository/voltaire/attachment.repository';
import { IpfsService } from 'src/ipfs/ipfs.service';

@Injectable()
export class AttachmentService {
  constructor(
    private readonly attachmentRepository: AttachmentRepository,
    private ipfsService: IpfsService,
  ) {}
  async uploadAttachmentToIPFS(
    attachment: Express.Multer.File | Buffer | Uint8Array | Blob | FormData,
  ): Promise<IPFSResponse> {
    try {
      return await this.ipfsService.uploadAttachmentToIPFS(attachment);
    } catch (error) {
      console.error(error?.response?.data || error?.response || error);
      throw new HttpException(
        error?.response?.data || 'An error occured',
        error?.response?.status || HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  async getAttachmentFromIPFS(hash: string, res: Response): Promise<any> {
    try {
      return await this.ipfsService.getAttachmentFromIPFS(hash, res);
    } catch (error) {
      console.error(error);
      throw new HttpException(
        error.response.statusText || 'An error occured',
        error.response.status,
      );
    }
  }
}
