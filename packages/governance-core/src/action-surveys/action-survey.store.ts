import type {
  GatewayAction,
  GatewayActions,
} from '../governance/gateway-actions';
import {
  openWithSurveys,
  type Action,
  type SurveySource,
} from '../../action-surveys/shared/action-survey.store';

// Shared with the queue backend; see packages/action-surveys/src/action-survey.store.ts.
export * from '../../action-surveys/shared/action-survey.store';

/**
 * Actions open for voting at `epoch`, from the gateway, oldest submission
 * first, with the surveys the chain attaches to each.
 */
export async function activeActions(
  source: SurveySource,
  gateway: GatewayActions,
  epoch: number,
  ref?: string,
  { listedActions }: { listedActions?: readonly GatewayAction[] } = {},
): Promise<Action[]> {
  const listed =
    listedActions ??
    (ref
      ? [(await gateway.findWithPoint(ref))?.action ?? null]
      : await gateway.openActions());
  return openWithSurveys(
    source,
    listed.filter((action): action is GatewayAction => action !== null),
    epoch,
  );
}
