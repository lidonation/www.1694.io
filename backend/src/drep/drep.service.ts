import type { TimelineOptions } from '../common/drep-timeline.types';
import { fetchVoteRationale } from './vote-rationale';
import type { DRepVotesFilters } from 'src/common/drep-votes.types';
import { cachedChainEpoch } from 'src/governance/profile-metrics';
import { MetadataFetcher, MetadataFetchError } from './metadata-fetcher';
import { hostedMetadataSchema } from './metadata-document.schema';
import {
  gatewayDrepProfile,
  publicGatewayMetadata,
  publicGatewayProfile,
} from './gateway-drep-profile';
import {
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { createDrepDto, ValidateMetadataDTO } from 'src/dto';
import * as blake from 'blakejs';
import { HttpService } from '@nestjs/axios';
import {
  catchError,
  firstValueFrom,
  forkJoin,
  from,
  map,
  mergeMap,
  Observable,
  of,
  scan,
  switchMap,
  timeout,
} from 'rxjs';
import { AxiosResponse } from 'axios';
import {
  DRepDelegatorsHistoryResponse,
  DRepRegistrationData,
  DRepTimelineParams,
  EpochActivityResponse,
  IPFSResponse,
  MetadataValidationStatus,
  TimelineEntry,
  TimelineFilters,
  TimelineResponse,
  ValidateMetadataResult,
  VoterNoteResponse,
  VotingActivityHistory,
} from 'src/common/types';
import { BlockfrostService } from 'src/blockfrost/blockfrost.service';
import { JsonLd } from 'jsonld/jsonld-spec';
import { Response } from 'express';
import { Currency } from 'src/common/enums';
import { Signature } from 'src/entities/signatures.entity';
import { MiscellaneousService } from 'src/miscellaneous/miscellaneous.service';
import { DRepRepository } from 'src/repository/voltaire/dRep.repository';
import { NoteRepository } from 'src/repository/voltaire/note.repository';
import { IpfsService } from 'src/ipfs/ipfs.service';
import { SignatureRepository } from 'src/repository/voltaire/signature.repository';
import { ReactionRepository } from 'src/repository/voltaire/reactions.repository';
import { CommentRepository } from 'src/repository/voltaire/comment.repository';
import { GovernanceService } from 'src/governance/governance.service';
import { ClaimService } from './claim.service';
import type { ClaimDrepInput } from './claim.contract';

@Injectable()
export class DrepService {
  constructor(
    private readonly drepRepository: DRepRepository,
    private readonly governanceService: GovernanceService,
    private readonly noteRepository: NoteRepository,
    private readonly reactionsRepository: ReactionRepository,
    private readonly commentRepository: CommentRepository,
    private readonly signatureRepository: SignatureRepository,
    private readonly httpService: HttpService,
    private readonly ipfsService: IpfsService,
    private readonly blockfrostService: BlockfrostService,
    private readonly miscService: MiscellaneousService,
    private readonly metadataFetcher: MetadataFetcher,
    private readonly claimService: ClaimService,
  ) {}

  async getAllDReps(
    query?: string,
    currentPage?: number,
    itemsPerPage?: number,
    sort?: string,
    order?: string,
    onChainStatus?: 'active' | 'inactive',
    campaignStatus?: 'claimed' | 'unclaimed',
    includeRetired?: true | false,
    type?: 'has_script',
  ) {
    const result = await this.governanceService.getAllDReps(
      query || '',
      currentPage || 1,
      itemsPerPage || 24,
      sort,
      order,
      onChainStatus,
      campaignStatus,
      includeRetired ?? false,
      type,
    );

    return {
      data: result.data,
      totalItems: result.pagination.total,
      currentPage: result.pagination.page,
      itemsPerPage: result.pagination.perPage,
      totalPages: result.pagination.totalPages,
      updatedAt: result.updatedAt,
      epoch: result.epoch,
      chainEpoch: result.chainEpoch,
    };
  }

  async getSingleDrepViaID(drepId: number) {
    return this.drepRepository.getSingleDrepViaID(drepId);
  }

  async getSingleDrepViaVoterID(drepVoterId: string) {
    const gateway = gatewayDrepProfile(this.blockfrostService, drepVoterId);
    try {
      const indexed = (await this.drepRepository.getSingleDrepViaVoterID(
        drepVoterId,
        true,
      )) as Record<string, unknown>;
      const profile = await gateway;
      return profile?.status === 'found'
        ? publicGatewayProfile(profile, indexed)
        : indexed;
    } catch (error) {
      if (error instanceof NotFoundException) {
        const profile = await gateway;
        if (profile) {
          if (profile.status === 'found') return publicGatewayProfile(profile);
          if (profile.status === 'not-found')
            throw new NotFoundException('DRep not found');
          throw new ServiceUnavailableException(
            'DRep lookup is temporarily unavailable',
          );
        }
        try {
          const blockfrostDrep =
            await this.blockfrostService.getDRepInfo(drepVoterId);
          if (!blockfrostDrep) {
            throw new NotFoundException('DRep not found on onchain!');
          }

          // The gateway's compatibility route can return epoch-snapshot amounts.
          // For an unindexed DRep leave stake unknown rather than calling those live.
          const delegators = this.blockfrostService.usesCardanoGateway
            ? null
            : await this.chainDelegatorTotals(drepVoterId);
          return {
            view: blockfrostDrep.drep_id,
            chain_id: blockfrostDrep.hex,
            delegation_vote_count: delegators?.count ?? null,
            voting_power: (
              parseFloat(blockfrostDrep.amount || '0') / 1000000
            ).toString(),
            // Blockfrost's amount is voting power (epoch snapshot), not live
            // stake: report live stake only from a complete delegator list.
            live_stake: delegators?.liveStakeAda ?? null,
            epoch_no: blockfrostDrep.active_epoch,
            retired: blockfrostDrep.retired,
            active: blockfrostDrep.active,
            metadata: null,
            metadata_url: null,
            has_script: blockfrostDrep.has_script,
            given_name: null,
            image_url: null,
            payment_address: null,
            objectives: null,
            motivations: null,
            qualifications: null,
            governance_vote_count: null,
            deposit: null,
            active_until: null,
            is_registered_as_sole_voter: false,
            stake_address: null,
            reg_address: null,
            type: blockfrostDrep.has_script ? 'scripted' : 'drep',
          };
        } catch (blockfrostError) {
          const status =
            blockfrostError instanceof HttpException
              ? blockfrostError.getStatus()
              : (blockfrostError?.response?.status ??
                blockfrostError?.status_code);
          if (status === 404) throw new NotFoundException('DRep not found');
          throw new ServiceUnavailableException(
            'DRep lookup is temporarily unavailable',
          );
        }
      }
      throw error;
    }
  }

  /**
   * Live delegator count and stake for a DRep the index has not reached yet.
   * Null unless every page was read: a partial list would understate both.
   */
  private async chainDelegatorTotals(
    drepId: string,
  ): Promise<{ count: number; liveStakeAda: string } | null> {
    const pageSize = 100;
    const maxPages = 20;
    let count = 0;
    let lovelace = 0n;
    try {
      for (let page = 1; page <= maxPages; page++) {
        const rows = (await this.blockfrostService.getDRepDelegators(
          drepId,
          page,
          pageSize,
        )) as { amount?: string }[];
        if (!Array.isArray(rows)) return null;
        for (const row of rows) {
          if (typeof row?.amount !== 'string' || !/^\d+$/.test(row.amount))
            return null;
          count += 1;
          lovelace += BigInt(row.amount);
        }
        if (rows.length < pageSize) {
          const whole = lovelace / 1_000_000n;
          const fraction = (lovelace % 1_000_000n)
            .toString()
            .padStart(6, '0')
            .replace(/0+$/, '');
          return {
            count,
            liveStakeAda: fraction ? `${whole}.${fraction}` : whole.toString(),
          };
        }
      }
      return null;
    } catch {
      return null;
    }
  }

  async getDrepCexplorerDetails(drepVoterId: string) {
    return this.drepRepository.getDrepDetails(drepVoterId);
  }

  private getFilters(filterValues?: string[]): TimelineFilters {
    const showAll = !filterValues || filterValues?.length === 0;

    return {
      includeVotingActivity: showAll || filterValues.includes('va'),
      includeDelegations: showAll || filterValues.includes('d'),
      includeNotes: showAll || filterValues.includes('n'),
      includeClaimedProfile: true,
      includeRegistration: true,
    };
  }

  async verifyOwnership(
    voterId: string,
    drepId: string,
  ): Promise<{ result: boolean; message: string; signatures?: Signature[] }> {
    try {
      if (!voterId || !drepId) {
        return {
          result: false,
          message: 'Too few arguments',
        };
      }

      const res = await this.drepRepository.verifyOwnership(voterId, drepId);

      if (voterId === drepId) {
        return {
          result: true,
          message: 'Ownership verified',
          signatures: res,
        };
      }

      if (!res) {
        return {
          result: false,
          message: 'No signature found for this voterId',
        };
      }

      if (!res.some((signature) => signature.drep_bech32 == drepId)) {
        return {
          result: false,
          message: 'Ownership verification failed',
          signatures: res,
        };
      }

      return {
        result: true,
        message: 'Ownership verified',
        signatures: Array.isArray(res) ? res : [res],
      };
    } catch (error) {
      throw new HttpException(
        'Failed to verify ownership',
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  private getTimeRange(
    startTimeCursor?: number,
    endTimeCursor?: number,
  ): { startingTime: Date; endingTime: Date } {
    const endingTime = endTimeCursor
      ? new Date(Number(endTimeCursor))
      : new Date();
    const startingTime = startTimeCursor
      ? new Date(Number(startTimeCursor))
      : new Date(endingTime.getTime() - 432000000); // 5 days ago
    return { startingTime, endingTime };
  }

  private createTimelineEntries<T extends { [key: string]: any }>(
    data: T[],
    type: string,
    timestampField: keyof T,
  ): TimelineEntry[] {
    return data.map((item) => ({
      ...item,
      type,
      timestamp: item[timestampField],
    }));
  }

  private isWithinTimeRange(
    timestamp: string | Date,
    startTime: Date,
    endTime: Date,
  ): boolean {
    const time = new Date(timestamp).getTime();
    return startTime.getTime() < time && endTime.getTime() > time;
  }

  async getDrepTimelineOptimized(
    voterId: string,
    options: {
      startTimeCursor?: number;
      endTimeCursor?: number;
      filterValues?: string[];
      minItems?: number;
      loadDirection?: 'older' | 'newer';
    } = {},
  ) {
    const result = await this.governanceService.getDRepTimeline(
      voterId,
      options,
    );
    return {
      appliedStartTime: options.startTimeCursor || Date.now() - 432000000, // 5 days ago default
      appliedEndTime: options.endTimeCursor || Date.now(),
      entries: result.entries,
    };
  }

  getDrepTimelineWithMinItemsLegacy({
    dRep,
    voterId,
    stakeKeyBech32,
    delegation,
    endTimeCursor,
    startTimeCursor,
    filterValues,
    minItems = 10,
    recursionDepth = 0,
    maxRecursionDepth = 3,
    loadDirection = 'older',
  }): Observable<TimelineResponse> {
    const endTime = Number(endTimeCursor) || Date.now();
    const startTime = Number(startTimeCursor) || Date.now();

    return this.getDrepTimeline({
      dRep,
      voterId,
      stakeKeyBech32,
      delegation,
      startTimeCursor: startTime,
      endTimeCursor: endTime,
      filterValues,
    }).pipe(
      switchMap((timelineEntries) => {
        if (
          timelineEntries.length >= minItems ||
          recursionDepth >= maxRecursionDepth
        ) {
          return of({
            appliedStartTime: startTime,
            appliedEndTime: endTime,
            entries: timelineEntries,
          });
        }

        let newStartDate: number, newEndDate: number;
        const timeExtension =
          2 * 24 * 60 * 60 * 1000 * Math.pow(2, recursionDepth);

        if (loadDirection === 'older') {
          newEndDate = startTime - 1 * 24 * 60 * 60 * 1000;
          newStartDate = newEndDate - timeExtension;
        } else {
          // For 'newer' direction
          const currentTime = Date.now();
          newStartDate = endTime + 1 * 24 * 60 * 60 * 1000;

          if (newStartDate >= currentTime) {
            return of({
              appliedStartTime: startTime,
              appliedEndTime: endTime,
              entries: timelineEntries,
            });
          }
          newEndDate = Math.min(newStartDate + timeExtension, currentTime);
        }

        return this.getDrepTimelineWithMinItemsLegacy({
          dRep,
          voterId,
          stakeKeyBech32,
          delegation,
          startTimeCursor: newStartDate,
          endTimeCursor: newEndDate,
          filterValues,
          minItems: minItems - timelineEntries.length,
          recursionDepth: recursionDepth + 1,
          maxRecursionDepth,
          loadDirection,
        }).pipe(
          map((newResult) => {
            const allEntries = [...timelineEntries, ...newResult.entries];

            const uniqueEntries = Array.from(
              new Map(
                allEntries.map((entry) => [
                  `${new Date(entry.timestamp).getTime()}-${entry.type}`,
                  entry,
                ]),
              ).values(),
            );

            uniqueEntries.sort((a, b) => {
              return (
                new Date(b.timestamp).getTime() -
                new Date(a.timestamp).getTime()
              );
            });

            return {
              appliedStartTime: Number(
                loadDirection === 'older'
                  ? newResult.appliedStartTime
                  : startTime,
              ),
              appliedEndTime: Number(
                loadDirection === 'newer' ? newResult.appliedEndTime : endTime,
              ),
              entries: uniqueEntries,
            };
          }),
        );
      }),
      catchError((error) => {
        console.error('Error in recursive timeline fetching:', error);
        throw new Error('Failed to fetch DRep timeline data recursively');
      }),
    );
  }

  getDrepTimelineFigures(voterId: string) {
    return this.governanceService.getDRepTimelineFigures(voterId);
  }

  getDrepTimelineWithMinItems({
    voterId,
    ...options
  }: TimelineOptions & { voterId: string }) {
    return from(this.governanceService.getDRepTimeline(voterId, options));
  }

  async getOptimizedDrepTimeline({
    voterId,
    cursor,
    filterValues,
    minItems = 10,
    loadDirection = 'older',
  }: any): Promise<TimelineResponse> {
    try {
      const result = await this.governanceService.getDRepTimeline(voterId, {
        cursor,
        filterValues,
        minItems,
        loadDirection: loadDirection as 'older' | 'newer',
      });

      return {
        epochs: result.epochs,
        nextCursor: result.nextCursor,
        prevCursor: result.prevCursor,
        appliedStartTime: 0,
        appliedEndTime: 0,
        entries: [],
      };
    } catch (error) {
      console.error('Error fetching optimized timeline:', error);
      return {
        epochs: [],
        nextCursor: null,
        prevCursor: null,
        appliedStartTime: 0,
        appliedEndTime: 0,
        entries: [],
      };
    }
  }

  async getLegacyDrepTimelineWithMinItems({
    voterId,
    startTimeCursor,
    endTimeCursor,
    filterValues,
    minItems = 10,
    loadDirection = 'older',
  }): Promise<TimelineResponse> {
    // Simple fallback that returns empty timeline
    console.warn('Using legacy timeline fallback - returning empty timeline');
    return {
      appliedStartTime: startTimeCursor || Date.now(),
      appliedEndTime: endTimeCursor || Date.now(),
      entries: [],
    };
  }

  getDrepTimeline({
    dRep,
    voterId,
    stakeKeyBech32,
    delegation,
    startTimeCursor,
    endTimeCursor,
    filterValues,
  }: DRepTimelineParams): Observable<TimelineEntry[]> {
    const filters = this.getFilters(filterValues);
    const { startingTime, endingTime } = this.getTimeRange(
      startTimeCursor,
      endTimeCursor,
    );
    const drepId = dRep?.drep_id;

    // Setting up observables for parallel data fetching
    const queries: Record<string, Observable<any>> = {
      epochs: this.getEpochs(startingTime, endingTime),
      votingHistory: filters.includeVotingActivity
        ? this.getDrepVotingActivity(voterId, startingTime, endingTime)
        : of<VotingActivityHistory[]>([]),
      delegatorsHistory: filters.includeDelegations
        ? this.getDrepDelegators(voterId, startingTime, endingTime)
        : of<DRepDelegatorsHistoryResponse>([]),
      notes:
        filters.includeNotes && drepId
          ? this.getDRepNotes(
              drepId,
              startingTime,
              endingTime,
              stakeKeyBech32,
              delegation,
            )
          : of<VoterNoteResponse>([]),
    };

    return from(Object.keys(queries)).pipe(
      mergeMap((key) => queries[key].pipe(map((result) => ({ key, result })))),
      scan(
        (acc, { key, result }) => {
          acc[key] = result;
          return acc;
        },
        {} as Record<string, any>,
      ),
      map((results) => {
        const timelineEntries: TimelineEntry[] = [];

        // Ensure epochs result exists before mapping
        if (results.epochs) {
          timelineEntries.push(
            ...this.createTimelineEntries(
              results.epochs,
              'epoch',
              'start_time',
            ),
          );
        }

        // Ensure votingHistory result exists before mapping
        if (results.votingHistory) {
          timelineEntries.push(
            ...this.createTimelineEntries(
              results.votingHistory,
              'voting_activity',
              'time_voted',
            ),
          );
        }

        // Ensure notes result exists before mapping
        if (results.notes) {
          timelineEntries.push(
            ...this.createTimelineEntries(
              results.notes,
              'note',
              'note_updatedAt',
            ),
          );
        }

        // Add delegators history directly
        if (results.delegatorsHistory) {
          timelineEntries.push(...results.delegatorsHistory);
        }

        // Process claimed profile
        if (
          filters.includeClaimedProfile &&
          drepId &&
          dRep?.drep_createdAt &&
          this.isWithinTimeRange(dRep.drep_createdAt, startingTime, endingTime)
        ) {
          timelineEntries.push({
            type: 'claimed_profile',
            timestamp: dRep.drep_createdAt,
            claimingId: drepId,
            claimedDRepId: voterId,
          });
        }

        // Remove duplicate timeline entries based on a unique identifier (e.g., timestamp and type)
        const uniqueEntries = Array.from(
          new Map(
            timelineEntries.map((entry) => [
              `${new Date(entry.timestamp).getTime()}-${entry.type}`,
              entry,
            ]),
          ).values(),
        );

        // Sort timeline entries by timestamp (latest first)
        uniqueEntries.sort((a, b) => {
          return (
            new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
          );
        });

        return uniqueEntries;
      }),
      timeout(100000),
      catchError((error) => {
        console.error('Error fetching DRep timeline data:', error);
        throw new Error('Failed to fetch DRep timeline data');
      }),
    );
  }

  getEpochs(
    startingTime: Date,
    endingTime: Date,
  ): Observable<EpochActivityResponse[]> {
    return from(this.drepRepository.getEpochs(startingTime, endingTime)).pipe(
      map((epochs) =>
        epochs.map((epoch) => ({
          ...epoch,
          type: 'epoch',
          timestamp: epoch.start_time,
        })),
      ),
    );
  }

  getDrepVotingActivity(
    drepVoterId: string,
    startingTime: Date,
    endingTime: Date,
  ): Observable<VotingActivityHistory[]> {
    return from(
      this.drepRepository.getDrepVotingActivity(
        drepVoterId,
        startingTime,
        endingTime,
      ),
    );
  }

  getDRepNotes(
    drepId: number,
    startingTime: Date,
    endingTime: Date,
    stakeKeyBech32?: string,
    delegation?: any,
  ): Observable<VoterNoteResponse> {
    return from(
      this.noteRepository.getDRepNotesWithVisibility(
        drepId,
        startingTime,
        endingTime,
        stakeKeyBech32,
        delegation,
      ),
    ).pipe(
      switchMap((allNotes) => {
        if (allNotes.length === 0) {
          return of([]);
        }

        // Using forkJoin to run reactions and comments observables for all notes
        const noteObservables = allNotes.map((note) => {
          return forkJoin({
            reactions: from(
              this.reactionsRepository.findByParent(note.note_id, 'note'),
            ),
            comments: from(
              this.commentRepository.getCommentsWithReactionsAndReplies(
                note.note_id,
                'note',
              ),
            ),
          }).pipe(
            map((result) => ({
              ...note,
              reactions: result.reactions,
              comments: result.comments,
              type: 'note',
            })),
          );
        });

        return forkJoin(noteObservables);
      }),
      catchError((error) => {
        console.error('Error fetching DRep notes:', error);
        return of([]);
      }),
    );
  }

  async registerDrep(claim: ClaimDrepInput, stakeKey: string) {
    try {
      const { profileId } = await this.claimService.claim(stakeKey, claim);
      const ids = [{ id: profileId }];
      return {
        insertedDrep: { identifiers: ids, generatedMaps: [], raw: ids },
      };
    } catch (error) {
      if (error instanceof HttpException) throw error;
      Logger.error('Failed to commit DRep claim');
      throw new HttpException(
        'Failed to register DRep',
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  async getEpochParams() {
    try {
      return await this.blockfrostService.getEpochParameters();
    } catch (error) {
      console.error('Blockfrost API call failed:', error);
      try {
        // Fallback to drep repository
        const fallbackResponse = await this.drepRepository.getEpochParams();
        if (fallbackResponse) {
          const modifiedRes = {
            ...fallbackResponse[0],
            nonce: String(fallbackResponse[0]?.nonce).slice(2),
            hash: String(fallbackResponse[0]?.hash).slice(2),
          };
          return modifiedRes;
        }
        return null;
      } catch (fallbackError) {
        console.error('Fallback to drep repository failed:', fallbackError);
        throw fallbackError;
      }
    }
  }

  async getDrepDelegatorsWithVotingPower(
    drepVoterId: string,
    currentPage: number,
    itemsPerPage: number,
    sort?: string,
    order?: string,
  ) {
    const [data, currentEpoch] = await Promise.all([
      this.drepRepository.getDrepDelegatorsWithVotingPower(
        drepVoterId,
        currentPage,
        itemsPerPage,
        sort,
        order,
      ),
      cachedChainEpoch(this.blockfrostService),
    ]);
    return { ...data, currentEpoch };
  }

  async updateDrepInfo(drepId: number, drep: createDrepDto, stakeKey: string) {
    const foundDrep = await this.drepRepository.findById(drepId);

    if (!foundDrep?.length) {
      throw new NotFoundException('Drep to be updated not found!');
    }
    if (!(await this.drepRepository.isProfileOwner(drepId, stakeKey)))
      throw new ForbiddenException('Only the profile owner can edit it');

    // Clean up the DTO
    delete drep.signatures;
    delete drep.stake_addr;
    delete drep.voter_id;
    delete drep.drep_bech32;

    const updatedDrep = Object.keys(drep).reduce((acc, key) => {
      let value = drep[key];
      try {
        value = JSON.parse(value);
      } catch (e) {
        // ignore
      }
      return { ...acc, [key]: value };
    }, {});

    return this.drepRepository.updateDrep(drepId, updatedDrep);
  }

  async validateMetadata({
    hash,
    url,
  }: ValidateMetadataDTO): Promise<ValidateMetadataResult> {
    try {
      const bytes = await this.metadataFetcher.fetch(url);
      try {
        const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
        hostedMetadataSchema.parse(JSON.parse(text));
      } catch {
        return {
          valid: false,
          status: MetadataValidationStatus.INCORRECT_FORMAT,
        };
      }
      if (blake.blake2bHex(bytes, undefined, 32) !== hash.toLowerCase()) {
        return { valid: false, status: MetadataValidationStatus.INVALID_HASH };
      }
      return { valid: true };
    } catch (error) {
      const status =
        error instanceof MetadataFetchError
          ? error.status
          : MetadataValidationStatus.URL_NOT_FOUND;
      // Log the reason only: the URL is user-supplied and may carry secrets.
      const reason =
        error instanceof MetadataFetchError
          ? error.status
          : String(
              (error as NodeJS.ErrnoException)?.code ??
                (error as Error)?.name ??
                'unknown',
            );
      Logger.warn(
        `Metadata fetch failed (${reason}); returned ${status}`,
        DrepService.name,
      );
      return { valid: false, status };
    }
  }

  async saveMetadata(metadata: unknown) {
    // Create a new metadata record in IPFS
    const { ipfs_hash, state } = await this.saveMetadataToIPFS(metadata);
    return { content: ipfs_hash, state };
  }

  async saveMetadataToIPFS(metadata: unknown): Promise<IPFSResponse> {
    try {
      return await this.ipfsService.uploadAttachmentToIPFS(
        Buffer.from(
          typeof metadata === 'string' ? metadata : JSON.stringify(metadata),
          'utf8',
        ),
      );
    } catch (error) {
      console.error(error);
      throw error;
    }
  }

  async getMetadataFromIPFS(hash: string, res: Response): Promise<JsonLd> {
    try {
      return await this.ipfsService.getAttachmentFromIPFS(hash, res);
    } catch (error) {
      console.error(error);
      throw new HttpException(error, HttpStatus.INTERNAL_SERVER_ERROR);
    }
  }

  async getStats(drepVoterId: string) {
    return this.drepRepository.getDrepStats(drepVoterId);
  }

  /**
   * Enriches delegation activity entries with current stake information
   * This adds voting power data where available from the current delegator table
   */
  private async enrichDelegationActivitiesWithStake(
    activities: any[],
  ): Promise<any[]> {
    const enrichedActivities = await Promise.all(
      activities.map(async (activity) => {
        if (activity.type === 'delegation' && activity.stake_address) {
          try {
            // Look up current stake info for this address using raw query
            const currentDelegation = await this.drepRepository.query(
              `
              SELECT drep_id, stake_address, amount_lovelace, voting_power_lovelace
              FROM drep_delegators 
              WHERE stake_address = $1
              LIMIT 1
            `,
              [activity.stake_address],
            );

            if (currentDelegation && currentDelegation.length > 0) {
              const delegation = currentDelegation[0];
              return {
                ...activity,
                // Add current stake information
                current_stake_lovelace: delegation.amount_lovelace,
                current_stake_ada: delegation.amount_lovelace
                  ? (
                      parseFloat(delegation.amount_lovelace) / 1_000_000
                    ).toFixed(6)
                  : '0',
                current_voting_power_lovelace: delegation.voting_power_lovelace,
                current_voting_power_ada: delegation.voting_power_lovelace
                  ? (
                      parseFloat(delegation.voting_power_lovelace) / 1_000_000
                    ).toFixed(6)
                  : '0',
                current_delegated_drep: delegation.drep_id,
                delegation_status:
                  delegation.drep_id === activity.target_drep
                    ? 'still_delegated'
                    : 'delegated_elsewhere',
                has_current_stake_info: true,
              };
            } else {
              return {
                ...activity,
                current_stake_ada: '0',
                current_voting_power_ada: '0',
                delegation_status: 'no_current_delegation',
                has_current_stake_info: false,
              };
            }
          } catch (error) {
            console.warn('Error enriching delegation with stake info:', error);
            return {
              ...activity,
              has_current_stake_info: false,
            };
          }
        }
        return activity;
      }),
    );

    return enrichedActivities;
  }

  getDrepDelegators(
    drepVoterId: string,
    startingTime: Date,
    endingTime: Date,
  ): Observable<DRepDelegatorsHistoryResponse> {
    return from(
      this.drepRepository.getDrepDelegators(
        drepVoterId,
        startingTime,
        endingTime,
      ),
    );
  }

  async isDrepRegistered(voterId: string) {
    return this.drepRepository.isDrepRegistered(voterId);
  }

  async getMetadata(voterId: string) {
    const profile = await gatewayDrepProfile(this.blockfrostService, voterId);
    if (profile?.status === 'found') {
      if (profile.metadata.status === 'loaded')
        return profile.metadata.document;
      if (profile.metadata.status === 'none') return null;
      if (profile.metadata.status === 'invalid') {
        throw new UnprocessableEntityException(
          'Published details are malformed',
        );
      }
    }
    const drepSnapshot = await this.governanceService.getSingleDRep(voterId);
    if (profile) {
      const indexed = publicGatewayMetadata(
        profile.status === 'found'
          ? profile.metadata
          : { status: 'unavailable' },
        drepSnapshot?.metadata,
      );
      if (indexed?.json_metadata != null) return indexed.json_metadata;
      const missing =
        profile.status === 'not-found' ||
        (profile.status === 'found' && profile.metadata.status === 'missing');
      if (missing && !indexed?.url && !drepSnapshot?.metadataUrl) return null;
      throw new ServiceUnavailableException('Profile details could not load');
    }

    if (drepSnapshot?.metadata?.json_metadata == null) {
      try {
        const blockfrostMetadata =
          await this.blockfrostService.getDRepMetadata(voterId);
        if (
          blockfrostMetadata?.json_metadata == null &&
          (blockfrostMetadata?.url || drepSnapshot?.metadataUrl)
        ) {
          throw new ServiceUnavailableException(
            'Published details could not be retrieved',
          );
        }
        return blockfrostMetadata?.json_metadata ?? null;
      } catch (error) {
        const status =
          error instanceof HttpException
            ? error.getStatus()
            : (error?.response?.status ?? error?.status_code);
        if (status === 422)
          throw new UnprocessableEntityException(
            'Published details are malformed',
          );
        if (status === 404 && !drepSnapshot?.metadataUrl) return null;
        throw new ServiceUnavailableException('Profile details could not load');
      }
    }

    return drepSnapshot.metadata.json_metadata ?? null;
  }

  async getVoltaireDRepViaVoterID(drepVoterId: string) {
    return this.drepRepository.getVoltaireDRepViaVoterID(drepVoterId);
  }

  async getVoterProfileData(stakeKey: string) {
    try {
      const stakeKeyInfo =
        await this.blockfrostService.getStakeAddressInfo(stakeKey);

      const profileData =
        await this.drepRepository.getVoterProfileData(stakeKey);

      if (!profileData.delegation) {
        return {
          walletBalance: stakeKeyInfo?.controlled_amount ?? null,
          delegatedToDRepView: null,
          delegatedToDRepRaw: null,
          delegatedToVotingPower: null,
          has_script: false,
          delegatedToIsRegistered: false,
          isDrep: false,
        };
      }

      if (!profileData.registration) {
        return {
          walletBalance: stakeKeyInfo?.controlled_amount ?? null,
          delegatedToDRepView: profileData.delegation.drep_view,
          delegatedToDRepRaw: profileData.delegation.drep_raw,
          delegatedToVotingPower: profileData.delegation.voting_power,
          has_script: profileData.delegation.has_script,
          delegatedToIsRegistered: false,
          isDrep: false,
        };
      }

      const isDrep =
        profileData.registration.stake_address_id ===
        profileData.delegation.stake_address_id;

      if (!isDrep) {
        return {
          walletBalance: stakeKeyInfo?.controlled_amount ?? null,
          delegatedToDRepView: profileData.delegation.drep_view,
          delegatedToDRepRaw: profileData.delegation.drep_raw,
          delegatedToVotingPower: profileData.delegation.voting_power,
          has_script: profileData.delegation.has_script,
          delegatedToIsRegistered:
            profileData.registration.deposit === null ||
            profileData.registration.deposit > 0,
          isDrep: false,
        };
      }

      return {
        walletBalance: stakeKeyInfo?.controlled_amount ?? null,
        selfDRepView: profileData.registration.view,
        selfDRepRaw: profileData.registration.raw,
        selfVotingPower: profileData.registration.voting_power,
        has_script: profileData.delegation.has_script,
        selfIsRegistered:
          profileData.registration.deposit === null ||
          profileData.registration.deposit > 0,
        isDrep,
      };
    } catch (error) {
      console.error('Error in getVoterProfileData:', error);
      return {
        isDrep: false,
        error: 'Failed to retrieve DRep profile data',
      };
    }
  }

  async getClaimedProfiles(voterId: string) {
    return this.drepRepository.getClaimedProfiles(voterId);
  }

  async getGovernanceParticipation(voterId: string) {
    try {
      return await this.drepRepository.getGovernanceParticipation(voterId);
    } catch {
      throw new HttpException(
        { participation: null, reason: 'lookup_failed' },
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }
  }

  async getVoteRationale(url: string, hash: string): Promise<unknown> {
    if (!(await this.drepRepository.hasVoteAnchor(url, hash)))
      throw new NotFoundException('Vote rationale not found');
    return fetchVoteRationale(this.metadataFetcher, url, hash);
  }

  async locateDRepGovAction(voterId: string, actionId: string) {
    try {
      return await this.drepRepository.locateDRepGovAction(voterId, actionId);
    } catch (cause) {
      Logger.error(
        'DRep vote locator lookup failed',
        cause instanceof Error ? cause.stack : String(cause),
        DrepService.name,
      );
      throw new ServiceUnavailableException(
        'Voting record lookup temporarily unavailable',
        { cause },
      );
    }
  }

  async getDRepVotedGovActions(
    voterId: string,
    currentPage: number,
    itemsPerPage: number,
    filters: DRepVotesFilters = {},
  ) {
    return this.drepRepository.getDRepVotedGovActions(
      voterId,
      currentPage,
      itemsPerPage,
      filters,
    );
  }
}
