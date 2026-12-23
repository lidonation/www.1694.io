import { HttpService } from '@nestjs/axios';
import { HttpException, HttpStatus, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Response } from 'express';
import { Readable } from 'node:stream';
import { lastValueFrom } from 'rxjs';
import {
  IPFSPinResponse,
  IPFSPinStatusResponse,
  IPFSResponse,
} from 'src/common/types';
import {
  addToCluster,
  clusterRequest,
  IPFS_REPLICATION as replication,
  IPFS_REQUEST as requestOptions,
  ipfsBaseUrl,
  ipfsCluster,
  type ClusterConfig,
} from '../action-surveys/shared/ipfs-cluster';
import { ClusterPinStatus } from './cluster.types';

@Injectable()
export class IpfsService {
  private readonly logger = new Logger(IpfsService.name);
  private readonly cluster: ClusterConfig | null;
  private readonly gatewayUrl: string;

  constructor(
    private readonly configService: ConfigService,
    private readonly httpService: HttpService,
  ) {
    this.cluster = ipfsCluster(this.configService);
    const gatewayUrl =
      this.configService.get<string>('IPFS_GATEWAY_URL') ||
      this.configService.get<string>('IPFS_KUBO_GATEWAY_URL');
    this.gatewayUrl = gatewayUrl ? ipfsBaseUrl(gatewayUrl, 'gateway') : '';
  }

  private ipfsPath(path: string): string {
    const unsafe =
      !path ||
      path.split('/').some((segment) => {
        try {
          const decoded = decodeURIComponent(segment);
          return (
            !segment ||
            decoded === '.' ||
            decoded === '..' ||
            /[?#\\]/.test(decoded)
          );
        } catch {
          return true;
        }
      });
    if (unsafe)
      throw new HttpException('Invalid IPFS path', HttpStatus.BAD_REQUEST);
    return path;
  }

  private failureReason(err: unknown): string {
    const { response, code } = (err ?? {}) as {
      response?: { status?: number };
      code?: string;
    };
    return String(response?.status ?? code ?? 'error');
  }

  private async withChain<T>(
    attempts: Array<{ label: string; fn: () => Promise<T> }>,
  ): Promise<T> {
    for (const { label, fn } of attempts) {
      try {
        return await fn();
      } catch (err) {
        this.logger.warn(`IPFS [${label}] failed: ${this.failureReason(err)}`);
      }
    }
    throw new HttpException(
      'All IPFS endpoints failed',
      HttpStatus.BAD_GATEWAY,
    );
  }

  private multipart(
    attachment: Express.Multer.File | Buffer | Uint8Array | Blob | FormData,
  ): FormData {
    let file: Blob;
    let name = 'attachment';
    if (attachment instanceof FormData) {
      const entries = Array.from(attachment.values());
      if (entries.length !== 1 || !(entries[0] instanceof Blob))
        throw new HttpException(
          'Expected one attachment file',
          HttpStatus.BAD_REQUEST,
        );
      file = entries[0];
      name = (file as File).name || name;
    } else if (attachment instanceof Blob) {
      file = attachment;
      name = (file as File).name || name;
    } else if (attachment instanceof Uint8Array) {
      file = new Blob([new Uint8Array(attachment)]);
    } else if (attachment?.buffer instanceof Buffer) {
      file = new Blob([new Uint8Array(attachment.buffer)], {
        type: attachment.mimetype,
      });
      name = attachment.originalname || name;
    } else {
      throw new HttpException(
        'Invalid attachment format',
        HttpStatus.BAD_REQUEST,
      );
    }
    const form = new FormData();
    form.append('file', file, name);
    return form;
  }

  async uploadAttachmentToIPFS(
    attachment: Express.Multer.File | Buffer | Uint8Array | Blob | FormData,
  ): Promise<IPFSResponse> {
    const form = this.multipart(attachment);
    return this.withChain<IPFSResponse>([
      ...(this.cluster
        ? [
            {
              label: 'cluster-add',
              fn: async () => {
                const added = await addToCluster(
                  this.httpService,
                  this.cluster,
                  form,
                );
                return {
                  ipfs_hash: added.cid,
                  name: added.name,
                  size: added.size,
                  state: 'queued' as const,
                };
              },
            },
          ]
        : []),
    ]);
  }

  async pinAttachmentToIPFS(hash: string): Promise<IPFSPinResponse> {
    return this.withChain<IPFSPinResponse>([
      ...(this.cluster
        ? [
            {
              label: 'cluster-pin',
              fn: async () => {
                await clusterRequest(
                  this.httpService,
                  this.cluster,
                  'post',
                  `/pins/${encodeURIComponent(hash)}`,
                  undefined,
                  replication,
                );
                return { ipfs_hash: hash, state: 'queued' as const };
              },
            },
          ]
        : []),
    ]);
  }

  async checkPinStatus(hash: string): Promise<IPFSPinStatusResponse> {
    return this.withChain<IPFSPinStatusResponse>([
      ...(this.cluster
        ? [
            {
              label: 'cluster-status',
              fn: async () => {
                const raw = await clusterRequest<ClusterPinStatus>(
                  this.httpService,
                  this.cluster,
                  'get',
                  `/pins/${encodeURIComponent(hash)}`,
                );
                if (
                  !raw?.peer_map ||
                  typeof raw.peer_map !== 'object' ||
                  Array.isArray(raw.peer_map)
                )
                  throw new Error('Invalid cluster status response');
                const states = Object.values(raw.peer_map).map(
                  (peer) => peer.status,
                );
                const state = states.some((s) =>
                  [
                    'pin_error',
                    'unpin_error',
                    'cluster_error',
                    'error',
                  ].includes(s),
                )
                  ? 'failed'
                  : states.length && states.every((s) => s === 'pinned')
                    ? 'pinned'
                    : states.length && states.every((s) => s === 'unpinned')
                      ? 'unpinned'
                      : 'queued';
                return {
                  ipfs_hash: hash,
                  state,
                  size: '0',
                  time_created: 0,
                  time_pinned: 0,
                } satisfies IPFSPinStatusResponse;
              },
            },
          ]
        : []),
    ]);
  }

  async unpinAttachmentFromIPFS(hash: string): Promise<IPFSPinResponse> {
    return this.withChain<IPFSPinResponse>([
      ...(this.cluster
        ? [
            {
              label: 'cluster-unpin',
              fn: async () => {
                await clusterRequest(
                  this.httpService,
                  this.cluster,
                  'delete',
                  `/pins/${encodeURIComponent(hash)}`,
                );
                return { ipfs_hash: hash, state: 'unpinned' as const };
              },
            },
          ]
        : []),
    ]);
  }

  async getAttachmentFromIPFS(path: string, res: Response): Promise<any> {
    const hash = this.ipfsPath(path);
    const streamAttempts = [
      ...(this.gatewayUrl
        ? [
            {
              label: 'cluster-gateway',
              url: `${this.gatewayUrl}/ipfs/${hash}`,
            },
          ]
        : []),
    ];
    for (const attempt of streamAttempts) {
      try {
        const response = await lastValueFrom(
          this.httpService.get<Readable>(attempt.url, {
            ...requestOptions,
            responseType: 'stream',
          }),
        );
        for (const [key, value] of Object.entries(response.headers || {}))
          res.setHeader(key, value as string);
        return response.data.pipe(res);
      } catch (err) {
        this.logger.warn(
          `IPFS stream [${attempt.label}] failed: ${this.failureReason(err)}`,
        );
      }
    }
    throw new HttpException(
      'Failed to stream IPFS content',
      HttpStatus.BAD_GATEWAY,
    );
  }
}
