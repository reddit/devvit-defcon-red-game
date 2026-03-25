import type { OrderType, ScenarioDefinition } from '../../shared/types/api';
import type { ScenarioDslPackageV1, ScenarioRoleDefinition } from '../../shared/types/scenarioDsl';

const LEGACY_ORDER_TYPES: OrderType[] = [
  'SET_DEFCON',
  'AUTHORIZE_INTERCEPT',
  'WARN_PUBLIC',
  'OPEN_HOTLINE',
  'LAUNCH_RETALIATION',
  'ABORT_LAUNCH',
  'EVACUATE_CITY',
  'AUTHORIZE_CONTINUITY',
  'RECALL_BOMBERS',
  'CONVENTIONAL_STRIKE',
  'DEPLOY_THAAD',
  'CANCEL_ORDER',
  'REQUEST_INTEL',
  'CONSULT_CABINET',
  'VIEW_SETTINGS',
  'SET_GENDER',
];

const LEGACY_ROLES: ScenarioRoleDefinition[] = [
  { id: 'player_president', kind: 'player', displayName: 'President' },
  { id: 'system', kind: 'system', displayName: 'System' },
  { id: 'walker', kind: 'advisor', displayName: 'Situation Watch Officer', sourceAdvisorId: 'walker' },
  { id: 'baerington', kind: 'advisor', displayName: 'National Security Advisor', sourceAdvisorId: 'baerington' },
  { id: 'brady', kind: 'advisor', displayName: 'STRATCOM Commander', sourceAdvisorId: 'brady' },
  { id: 'secdef', kind: 'advisor', displayName: 'Secretary of Defense', sourceAdvisorId: 'secdef' },
  { id: 'cjcs', kind: 'advisor', displayName: 'Chairman, Joint Chiefs', sourceAdvisorId: 'cjcs' },
  { id: 'dni', kind: 'advisor', displayName: 'Director of National Intelligence', sourceAdvisorId: 'dni' },
  { id: 'park', kind: 'advisor', displayName: 'Cyber Intelligence Director', sourceAdvisorId: 'park' },
  { id: 'counsel', kind: 'advisor', displayName: 'White House Counsel', sourceAdvisorId: 'counsel' },
  { id: 'fema', kind: 'advisor', displayName: 'FEMA Administrator', sourceAdvisorId: 'fema' },
  { id: 'foreign', kind: 'foreign', displayName: 'Foreign Hotline Contact', sourceAdvisorId: 'foreign' },
];

function legacyActionId(orderType: OrderType): string {
  return `legacy.${orderType.toLowerCase()}`;
}

export function buildLegacyScenarioDslPackage(
  scenario: ScenarioDefinition
): ScenarioDslPackageV1 {
  return {
    version: '1.0',
    metadata: {
      scenarioId: scenario.id,
      title: `${scenario.name} (Legacy Adapter)`,
      summary: scenario.summary,
      maxDurationSeconds: 1200,
      singleDecisionFocus: true,
      publishState: 'published',
      playerRole: 'President of the United States',
    },
    roles: LEGACY_ROLES,
    actions: LEGACY_ORDER_TYPES.map((orderType) => ({
      id: legacyActionId(orderType),
      label: `Legacy ${orderType}`,
      actorRoleId: 'player_president',
      aliases: [],
      isPrimaryDecision: orderType === 'LAUNCH_RETALIATION',
      legacyOrderType: orderType,
    })),
    timeline: [],
    visualization: {
      channels: [{ id: 'legacy', description: 'Legacy compatibility visualization stream.' }],
      defaultTheme: 'legacy',
    },
  };
}
