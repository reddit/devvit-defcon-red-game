import { GameState, GameConfig, AdvisorId } from '../../shared/types/api';

/**
 * Available scenarios for MVP
 */
const SCENARIOS = {
  rogue_dprk_slbm_misfire: {
    id: 'rogue_dprk_slbm_misfire',
    name: 'DPRK Accidental Launch',
    trueAttribution: 'DPRK_accidental',
    publicAttributionGuess: {
      DPRK: 0.55,
      Russia: 0.15,
      China: 0.10,
      Iran: 0.10,
      CyberSpoof: 0.10,
    },
    initialMessage:
      'Sir, NORAD reports a ballistic object on a suborbital trajectory. Estimated impact: Chicago. ETA varies by model.',
  },
  china_test_off_script: {
    id: 'china_test_off_script',
    name: 'Chinese Test Malfunction',
    trueAttribution: 'China_test_malfunction',
    publicAttributionGuess: {
      China: 0.45,
      Russia: 0.25,
      DPRK: 0.15,
      Iran: 0.10,
      CyberSpoof: 0.05,
    },
    initialMessage:
      'Mr. President, we have an unidentified ballistic object inbound to CONUS. Launch signature suggests DF-series missile. Chicago projected impact.',
  },
  russian_false_flag: {
    id: 'russian_false_flag',
    name: 'Russian False Flag Operation',
    trueAttribution: 'Russia_false_flag',
    publicAttributionGuess: {
      Russia: 0.70,
      Unknown: 0.15,
      CyberSpoof: 0.10,
      China: 0.05,
    },
    initialMessage:
      'Mr. President, satellite tracking shows a probable ICBM launch from northern Russia. Trajectory toward Chicago. This could be deliberate.',
  },
};

/**
 * Create initial game state for a new session
 */
export function createInitialState(sessionId: string, config: GameConfig): GameState {
  // Select scenario
  const scenarioId = config.scenarioId || 'rogue_dprk_slbm_misfire';
  const scenario = SCENARIOS[scenarioId as keyof typeof SCENARIOS];

  if (!scenario) {
    throw new Error(`Unknown scenario: ${scenarioId}`);
  }

  const initialTimeSeconds = config.initialTimeToImpactMinutes * 60;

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
    scenario: {
      id: scenario.id,
      trueAttribution: scenario.trueAttribution,
      publicAttributionGuess: scenario.publicAttributionGuess,
    },
    threatTracks: [
      {
        trackId: 'track_primary',
        description: scenario.initialMessage,
        etaToImpactSeconds: initialTimeSeconds,
        confidenceLaunchOrigin: scenario.publicAttributionGuess,
        warheadAssessment: 'possible_nuclear',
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
    foreignPosture: {
      Russia: {
        nuclearAlertLevel: 'elevated',
        hairTrigger: 0.3,
        hotlineStatus: 'available',
      },
      China: {
        nuclearAlertLevel: 'elevated',
        hairTrigger: 0.25,
        hotlineStatus: 'available',
      },
      DPRK: {
        commsStatus: 'dark',
        hairTrigger: 0.7,
      },
    },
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
        content: `DEFCON RED initiated. ${scenario.initialMessage}`,
        tMinus: initialTimeSeconds,
      },
    ],
    eventLog: [`T-${initialTimeSeconds}s: Session started. Scenario: ${scenario.name}`],
  };

  return state;
}

/**
 * Get list of available scenarios
 */
export function getAvailableScenarios() {
  return Object.values(SCENARIOS).map((s) => ({
    id: s.id,
    name: s.name,
  }));
}
