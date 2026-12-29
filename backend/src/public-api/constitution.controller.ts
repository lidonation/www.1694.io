import { Controller, NotFoundException } from '@nestjs/common';
import { ConstitutionTexts } from 'src/constitution/constitution-texts.service';
import { ConstitutionService } from 'src/constitution/constitution.service';
import type {
  ConstitutionBlock,
  ConstitutionVersion,
} from 'src/constitution/constitution.types';
import { GatewayActions } from 'src/governance/gateway-actions';
import { GovernanceService } from 'src/governance/governance.service';
import {
  getConstitution,
  getConstitutionVersion,
  listConstitutionVersions,
} from './constitution.routes';
import type { RouteAnswer, RouteInput } from './contract';
import { Input, PublicRoute } from './public-route';
import { gatewayFreshness, unavailable } from './strict-gateway';

type Summary = RouteAnswer<typeof listConstitutionVersions>['data'][number];

const STATUS = {
  in_force: 'in-force',
  replaced: 'replaced',
  not_ratified: 'not-ratified',
  proposed: 'proposed',
  unknown: 'unknown',
} as const satisfies Record<ConstitutionVersion['status'], Summary['status']>;

const TEXT_STATE = {
  match: 'verified',
  mismatch: 'mismatch',
  unreachable: 'unavailable',
} as const;

@Controller()
export class PublicConstitutionController {
  constructor(
    private readonly constitution: ConstitutionService,
    private readonly texts: ConstitutionTexts,
    private readonly gateway: GatewayActions,
    private readonly governance: GovernanceService,
  ) {}

  @PublicRoute(getConstitution)
  async current(): Promise<RouteAnswer<typeof getConstitution>> {
    const { versions, inForceVersionId } = await this.history();
    const version = versions.find(({ id }) => id === inForceVersionId);
    // The ledger is ahead of the actions the gateway has.
    if (!version) throw unavailable('Constitution in force');
    return this.withText(version);
  }

  @PublicRoute(listConstitutionVersions)
  async list(
    @Input()
    { page, pageSize }: RouteInput<typeof listConstitutionVersions>,
  ): Promise<RouteAnswer<typeof listConstitutionVersions>> {
    const [{ versions }, freshness] = await Promise.all([
      this.history(),
      gatewayFreshness(this.gateway, this.governance),
    ]);
    const start = (page - 1) * pageSize;
    return {
      data: await this.summaries(versions.slice(start, start + pageSize)),
      page: {
        number: page,
        size: pageSize,
        totalItems: versions.length,
        totalPages: Math.ceil(versions.length / pageSize),
      },
      freshness,
    };
  }

  @PublicRoute(getConstitutionVersion)
  async version(
    @Input() { id }: RouteInput<typeof getConstitutionVersion>,
  ): Promise<RouteAnswer<typeof getConstitutionVersion>> {
    const { versions } = await this.history();
    const version = versions.find((entry) => publicId(entry) === id);
    if (!version) throw new NotFoundException('Constitution version not found');
    return this.withText(version);
  }

  private async history() {
    const { history, partial } = await this.constitution.readHistory();
    if (partial || history.ledgerStatus === 'unavailable')
      throw unavailable(partial ? 'Constitution actions' : 'Ledger state');
    return history;
  }

  private async withText(version: ConstitutionVersion) {
    const [[summary], { textCheck, text }, freshness] = await Promise.all([
      this.summaries([version]),
      this.texts.read(version.anchor),
      gatewayFreshness(this.gateway, this.governance),
    ]);
    return {
      data: {
        ...summary,
        textState: text ? TEXT_STATE[textCheck] : ('unavailable' as const),
        title: text?.title ?? null,
        sections: (text?.parts ?? []).flatMap((part) =>
          part.sections.map((section) => ({
            id: section.slug,
            part: part.label,
            partTitle: part.title,
            title: section.title,
            text: section.blocks.map(plainText).join('\n'),
          })),
        ),
      },
      freshness,
    };
  }

  private async summaries(versions: ConstitutionVersion[]): Promise<Summary[]> {
    const epochs = versions.flatMap((version) =>
      [version.enteredForceEpoch, version.leftForceEpoch].filter(
        (epoch) => epoch !== null,
      ),
    );
    const bounds = await this.gateway.epochBounds([...new Set(epochs)]);
    const point = (epoch: number | null, edge: 'start' | 'end') =>
      epoch === null
        ? null
        : { epoch, date: bounds.get(epoch)?.[edge] ?? null };
    return versions.map((version) => ({
      id: publicId(version),
      name: version.name,
      status: STATUS[version.status],
      submitted: version.actionId && {
        epoch: version.submittedEpoch,
        date: version.submittedAt,
      },
      inForceFrom: point(version.enteredForceEpoch, 'start'),
      inForceUntil: point(version.leftForceEpoch, 'end'),
      documentUrl: version.anchor?.url ?? null,
      documentHash: version.anchor?.hash ?? null,
      guardrailsScriptHash: version.guardrailsScriptHash,
    }));
  }
}

/** The site's ID changes once a version gets a name such as `2.4`. */
const publicId = ({ actionId, id }: ConstitutionVersion) => actionId ?? id;

function plainText(block: ConstitutionBlock): string {
  if (block.type === 'row') return block.cells.join(' | ');
  return block.type === 'item' ? `${block.marker} ${block.text}` : block.text;
}
