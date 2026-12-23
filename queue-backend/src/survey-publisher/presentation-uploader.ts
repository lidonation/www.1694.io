import { HttpService } from '@nestjs/axios';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { gatewayFailureReason } from '../action-surveys/shared/gateway-failure';
import {
  addToCluster,
  ipfsCluster,
} from '../action-surveys/shared/ipfs-cluster';

/** Adds survey documents to the private IPFS cluster, which pins them. */
@Injectable()
export class PresentationUploader {
  constructor(
    private readonly config: ConfigService,
    private readonly http: HttpService,
  ) {}

  async upload(document: Buffer): Promise<string> {
    const cluster = ipfsCluster(this.config);
    if (!cluster) throw new Error('IPFS cluster is not configured');
    const form = new FormData();
    form.append('file', new Blob([new Uint8Array(document)]), 'attachment');
    // Keep only the reason: the HTTP error carries the cluster password.
    const added = await addToCluster(this.http, cluster, form).catch(
      (error: unknown) => gatewayFailureReason(error),
    );
    if (typeof added === 'string')
      throw new Error(`IPFS upload failed: ${added}`);
    if (!/^[a-zA-Z0-9]{32,100}$/.test(added.cid))
      throw new Error('Invalid presentation CID');
    return added.cid;
  }
}
