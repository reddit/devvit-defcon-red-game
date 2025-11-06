import { GameState, GameConfig, AdvisorId } from '../../shared/types/api';
import { selectScenarioV2, generateLaunchCode } from './scenariosV2';

/**
 * Create initial game state for a new session
 */
export function createInitialState(sessionId: string, config: GameConfig): GameState {
  // Select scenario using V2 system
  const scenario = selectScenarioV2(config.scenarioId);
  const initialTimeSeconds = config.initialTimeToImpactMinutes * 60;

  // Get initial attribution confidence from first timeline entry
  const firstTimelineEntry = scenario.attributionTimeline[0];
  const initialConfidence = firstTimelineEntry?.confidenceUpdates || {
    DPRK: 0.3,
    Russia: 0.4,
    China: 0.3,
  };

  // Generate initial threat description from scenario
  const initialMessage = `Sir, NORAD reports ballistic object inbound to Chicago. ${scenario.radarSignature}`;

  // Apply scenario's foreign posture modifiers to base values
  const baseHairTrigger = { Russia: 0.3, China: 0.25, DPRK: 0.7 };
  const foreignPosture = {
    Russia: {
      nuclearAlertLevel: 'elevated',
      hairTrigger: baseHairTrigger.Russia + (scenario.foreignPostureModifiers.Russia.hairTriggerMod || 0),
      hotlineStatus: 'available' as const,
    },
    China: {
      nuclearAlertLevel: 'elevated',
      hairTrigger: baseHairTrigger.China + (scenario.foreignPostureModifiers.China.hairTriggerMod || 0),
      hotlineStatus: 'available' as const,
    },
    DPRK: {
      commsStatus: scenario.commsPatterns.DPRK.includes('dark') ? 'dark' : 'available',
      hairTrigger: baseHairTrigger.DPRK + (scenario.foreignPostureModifiers.DPRK.hairTriggerMod || 0),
    },
  };

  // Create initial state
  const state: GameState = {
    sessionId,
    clock: {
      tMinusSeconds: initialTimeSeconds,
      tickSeconds: 1,
      realTimePerTickMs: 1000,
      phase: 'preImpact',
      lastTickAt: Date.now(),
    },
    scenario, // Full scenario definition (includes hidden truth)
    threatTracks: [
      {
        trackId: 'track_primary',
        description: initialMessage,
        etaToImpactSeconds: initialTimeSeconds,
        confidenceLaunchOrigin: initialConfidence,
        warheadAssessment: scenario.warheadArmed ? 'probable_nuclear' : 'possible_nuclear',
        interceptStatus: 'none',
      },
    ],
    usPosture: {
      defcon: {
        STRATCOM: 2,
        NORTHCOM: 2,
      },
      continuity: {
        presidentLocation: 'White House Situation Room',
        cabinetEvacuating: false,
      },
    },
    foreignPosture,
    domestic: {
      publicAlerted: false,
      panicLevel: 0.15,
      cabinetLoyalty: 0.75,
    },
    advisors: {
      walker: {
        id: 'walker' as AdvisorId,
        name: 'Capt. Olivia Walker',
        role: 'Situation Room Watch Officer',
        stress: 0.3,
        loyalty: 0.85,
        stance: 'facts_only',
        alive: true,
      },
      baerington: {
        id: 'baerington' as AdvisorId,
        name: 'Jake Baerington',
        role: 'Deputy National Security Advisor',
        stress: 0.4,
        loyalty: 0.7,
        stance: 'restraint_verify',
        alive: true,
      },
      brady: {
        id: 'brady' as AdvisorId,
        name: 'Gen. Anthony Brady',
        role: 'STRATCOM Commander',
        stress: 0.25,
        loyalty: 0.65,
        stance: 'retaliate_now',
        alive: true,
      },
    },
    messages: [
      {
        id: `msg_${Date.now()}_initial`,
        timestamp: Date.now(),
        role: 'system',
        content: `DEFCON RED initiated. ${initialMessage}`,
        tMinus: initialTimeSeconds,
      },
    ],
    eventLog: [`T-${initialTimeSeconds}s: Session started. Scenario: ${scenario.name}`],

    // V2 additions
    pendingOrders: [],
    activeHotlines: [],
    nuclearAuth: {
      launchCode: generateLaunchCode(),
      codeExpiry: initialTimeSeconds - 300, // Code changes at T-5min
    },
    lastProactiveBriefing: {
      walker: Infinity,
      baerington: Infinity,
      brady: Infinity,
    },
    postImpactTimer: undefined, // Set to 120 when T-0 is reached
  };

  return state;
}

/**
 * Get list of available scenarios
 */
export function getAvailableScenarios() {
  // Import SCENARIOS_V2 here to avoid circular dependency
  const { SCENARIOS_V2 } = require('./scenariosV2');
  return Object.values(SCENARIOS_V2).map((s: any) => ({
    id: s.id,
    name: s.name,
  }));
}
