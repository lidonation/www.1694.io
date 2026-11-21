import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsDefined,
  IsObject,
  IsString,
  Matches,
  MaxLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

export class ProposalCommentData {
  @IsString()
  @Matches(/^[1-9]\d*$/)
  @MaxLength(20)
  bd_proposal_id: string;

  @IsString()
  @Matches(/\S/)
  @MaxLength(2500)
  comment_text: string;

  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsString()
  @Matches(/^[1-9]\d*$/)
  @MaxLength(20)
  comment_parent_id?: string;
}

export class ProposalCommentRequest {
  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => ProposalCommentData)
  data: ProposalCommentData;
}

export class ProposalVoteData {
  @IsString()
  @Matches(/^[1-9]\d*$/)
  @MaxLength(20)
  bd_poll_id: string;

  @IsBoolean()
  vote_result: boolean;
}

export class ProposalVoteRequest {
  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => ProposalVoteData)
  data: ProposalVoteData;
}
