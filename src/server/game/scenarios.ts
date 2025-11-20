import { GameState, GameConfig, AdvisorId } from '../../shared/types/api';
import { Missile, MissileType, MissileCountry, MissileStatus, InterceptBase } from '../../shared/types/game';
import { selectScenarioV2, generateLaunchCode } from '../../shared/scenariosV2';
import { GBI_BASES } from './interceptGeometry';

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
      thaadDeployed: false,
      interceptBases: GBI_BASES.map((base) => ({
        ...base,
        availableInterceptors: base.totalInterceptors, // All interceptors available at start
      })) as InterceptBase[],
      interceptZones: [], // Will be calculated each tick
    },
    foreignPosture,
    domestic: {
      publicAlerted: false,
      panicLevel: 0.15,
      cabinetLoyalty: 0.75,
      evacuationOrdered: false,
      cogActivated: false,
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
        inMeeting: true, // Core advisor - in meeting from start
      },
      baerington: {
        id: 'baerington' as AdvisorId,
        name: 'Jake Baerington',
        role: 'Deputy National Security Advisor',
        stress: 0.4,
        loyalty: 0.7,
        stance: 'restraint_verify',
        alive: true,
        inMeeting: true, // Core advisor - in meeting from start
      },
      brady: {
        id: 'brady' as AdvisorId,
        name: 'Gen. Anthony Brady',
        role: 'STRATCOM Commander',
        stress: 0.25,
        loyalty: 0.65,
        stance: 'retaliate_now',
        alive: true,
        inMeeting: true, // Core advisor - in meeting from start
      },
      secdef: {
        id: 'secdef' as AdvisorId,
        name: 'Raymond Hayes',
        role: 'Secretary of Defense',
        stress: 0.35,
        loyalty: 0.8,
        stance: 'continuity_first',
        alive: true,
        inMeeting: true, // Core advisor - in meeting from start
      },
      park: {
        id: 'park' as AdvisorId,
        name: 'Anna Park',
        role: 'Director of Cyber Intelligence',
        stress: 0.4,
        loyalty: 0.75,
        stance: 'data_attribution',
        alive: true,
        inMeeting: false, // Can be called in later
      },
      counsel: {
        id: 'counsel' as AdvisorId,
        name: 'Michael Chen',
        role: 'White House Counsel',
        stress: 0.5,
        loyalty: 0.85,
        stance: 'legal_constraint',
        alive: true,
        inMeeting: false, // Can be called in later
      },
      fema: {
        id: 'fema' as AdvisorId,
        name: 'Sarah Martinez',
        role: 'FEMA Administrator',
        stress: 0.45,
        loyalty: 0.7,
        stance: 'save_civilians',
        alive: true,
        inMeeting: false, // Can be called in later
      },
      foreign: {
        id: 'foreign' as AdvisorId,
        name: 'Foreign Contact',
        role: 'International Communications',
        stress: 0.6,
        loyalty: 0.5,
        stance: 'de_escalate',
        alive: true,
        inMeeting: false, // Only joins when hotline is opened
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
      // Initial briefings from each advisor
      {
        id: `msg_${Date.now()}_walker_brief`,
        timestamp: Date.now() + 100,
        role: 'advisor',
        from: 'walker',
        content: `Sir, this is Captain Walker, Situation Room Watch Officer. ${scenario.radarSignature}. We're tracking the object with all available sensors. Chicago is the projected impact point. Current ETA: ${Math.floor(initialTimeSeconds / 60)} minutes.`,
        tMinus: initialTimeSeconds,
      },
      {
        id: `msg_${Date.now()}_baerington_brief`,
        timestamp: Date.now() + 200,
        role: 'advisor',
        from: 'baerington',
        content: `Mr. President, Jake Baerington here. Attribution is still developing. We need to avoid premature action that could trigger miscalculation. Diplomatic channels are standing by.`,
        tMinus: initialTimeSeconds,
      },
      {
        id: `msg_${Date.now()}_brady_brief`,
        timestamp: Date.now() + 300,
        role: 'advisor',
        from: 'brady',
        content: `Sir, General Brady, STRATCOM. Nuclear forces are at DEFCON 2. We have response options prepared. Standing by for your orders, Mr. President.`,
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
      secdef: Infinity,
      park: Infinity,
      counsel: Infinity,
      fema: Infinity,
      foreign: Infinity,
    },
    postImpactTimer: undefined, // Set to 120 when T-0 is reached
    usLaunches: [], // Track US nuclear launches
    interceptLaunches: [], // Track GBI intercept launches

    // V3 - Unified missile tracking
    missiles: [
      {
        id: 'missile_threat_primary',
        type: 'threat' as MissileType,
        country: 'Unknown' as MissileCountry,
        launchedAt: Date.now(),
        launchedAtTMinus: initialTimeSeconds,

        // Origin with high uncertainty covering Russia/China/DPRK region
        origin: {
          lat: 42.0, // Roughly Russia/DPRK border region
          lon: 130.0,
          uncertainty: 2000, // 2000km radius covers large area
        },

        // Target: Chicago
        target: {
          lat: 41.8781,
          lon: -87.6298,
        },

        timeToImpact: initialTimeSeconds,
        totalFlightTime: initialTimeSeconds, // Assumes missile launched at T-initial

        status: 'inFlight' as MissileStatus,
        warheadAssessment: scenario.warheadArmed ? 'nuclear' : 'unknown',

        // Attribution confidence from scenario
        confidenceLaunchOrigin: initialConfidence,
        description: `Ballistic object inbound to Chicago. ${scenario.radarSignature}`,
      },
    ],

    // V4 - Conversation tracking (redundancy reduction)
    conversationContext: {
      topicsDiscussed: {},
      userInstructions: [],
      conversationSummary: undefined,
      lastSummaryAt: undefined,
    },

    // V5 - Sequential conversation threading
    currentConversationId: undefined,
    turnCount: 0,
  };

  return state;
}

/**
 * Get list of available scenarios
 */
export function getAvailableScenarios() {
  // Import SCENARIOS_V2 here to avoid circular dependency
  const { SCENARIOS_V2 } = require('../../shared/scenariosV2');
  return Object.values(SCENARIOS_V2).map((s: any) => ({
    id: s.id,
    name: s.name,
  }));
}
