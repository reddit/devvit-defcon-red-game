import { GameState, GameConfig, AdvisorId, ScenarioDefinition } from '../../shared/types/api';
import { Missile, MissileType, MissileCountry, MissileStatus, InterceptBase } from '../../shared/types/game';
import { selectScenarioV2, generateLaunchCode } from '../../shared/scenariosV2';
import { GBI_BASES } from './interceptGeometry';
import { getSalutation } from '../utils/salutation';
import { buildLegacyScenarioDslPackage } from './scenarioAdapterLegacy';
import { activateScenarioRuntime } from './scenarioRuntime';

/**
 * Create initial game state for a new session
 */
export function createInitialState(
  sessionId: string,
  config: GameConfig,
  resolvedScenario?: ScenarioDefinition
): GameState {
  // Select scenario using resolved override when provided, otherwise built-in V2 selection.
  const scenario = resolvedScenario || selectScenarioV2(config.scenarioId);
  const initialTimeSeconds = config.initialTimeToImpactMinutes * 60;

  // Get initial attribution confidence from first timeline entry
  const firstTimelineEntry = scenario.attributionTimeline[0];
  const initialConfidence = firstTimelineEntry?.confidenceUpdates || {
    DPRK: 0.3,
    Russia: 0.4,
    China: 0.3,
  };

  // Generate initial threat description from scenario
  // Note: Using undefined defaults to male salutation since gender preference is loaded after session creation
  const initialMessage = `${getSalutation(undefined, false)}, NORAD reports ballistic object inbound to Chicago. ${scenario.radarSignature}`;

  // Apply scenario's foreign posture modifiers to base values
  const baseHairTrigger = { Russia: 0.3, China: 0.25, DPRK: 0.7, Iran: 0.6 };
  const foreignPosture = {
    // Adversaries
    Russia: {
      nuclearAlertLevel: 'elevated',
      hairTrigger: baseHairTrigger.Russia + (scenario.foreignPostureModifiers.Russia.hairTriggerMod || 0),
      hotlineStatus: 'available' as const,
      isAlly: false,
    },
    China: {
      nuclearAlertLevel: 'elevated',
      hairTrigger: baseHairTrigger.China + (scenario.foreignPostureModifiers.China.hairTriggerMod || 0),
      hotlineStatus: 'available' as const,
      isAlly: false,
    },
    DPRK: {
      nuclearAlertLevel: 'elevated',
      hairTrigger: baseHairTrigger.DPRK + (scenario.foreignPostureModifiers.DPRK.hairTriggerMod || 0),
      hotlineStatus: scenario.commsPatterns.DPRK.includes('dark') ? 'closed' as const : 'available' as const,
      commsStatus: scenario.commsPatterns.DPRK.includes('dark') ? 'dark' : 'available',
      isAlly: false,
    },
    Iran: {
      nuclearAlertLevel: 'normal',
      hairTrigger: baseHairTrigger.Iran,
      hotlineStatus: 'available' as const,
      isAlly: false,
    },
    // Allies - for verification and coordination
    UK: {
      hotlineStatus: 'available' as const,
      isAlly: true,
    },
    Canada: {
      hotlineStatus: 'available' as const,
      isAlly: true,
    },
    Australia: {
      hotlineStatus: 'available' as const,
      isAlly: true,
    },
    NewZealand: {
      hotlineStatus: 'available' as const,
      isAlly: true,
    },
    France: {
      hotlineStatus: 'available' as const,
      isAlly: true,
    },
    NATO: {
      hotlineStatus: 'available' as const,
      isAlly: true,
    },
    Israel: {
      hotlineStatus: 'available' as const,
      isAlly: true,
    },
    Japan: {
      hotlineStatus: 'available' as const,
      isAlly: true,
    },
    SouthKorea: {
      hotlineStatus: 'available' as const,
      isAlly: true,
    },
  };

  // Total ICBM flight time is always 31 minutes - game starts mid-flight
  const TOTAL_FLIGHT_TIME_SECONDS = 31 * 60; // 1860 seconds
  const elapsedFlightTime = TOTAL_FLIGHT_TIME_SECONDS - initialTimeSeconds;

  // Create initial state
  const state: GameState = {
    sessionId,
    sessionStartedAt: Date.now(),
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
        name: 'Lt. Cmdr. Elena Torres',
        role: 'Situation Room Watch Officer',
        stress: 0.3,
        loyalty: 0.85,
        stance: 'facts_only',
        alive: true,
        inMeeting: true, // Core advisor - in meeting from start
      },
      baerington: {
        id: 'baerington' as AdvisorId,
        name: 'Dr. Marcus Sullivan',
        role: 'National Security Advisor',
        stress: 0.4,
        loyalty: 0.7,
        stance: 'restraint_verify',
        alive: true,
        inMeeting: true, // Core advisor - in meeting from start
      },
      brady: {
        id: 'brady' as AdvisorId,
        name: 'Gen. David Chen',
        role: 'STRATCOM Commander',
        stress: 0.25,
        loyalty: 0.65,
        stance: 'retaliate_now',
        alive: true,
        inMeeting: true, // Core advisor - in meeting from start
      },
      secdef: {
        id: 'secdef' as AdvisorId,
        name: 'Robert Kimball',
        role: 'Secretary of Defense',
        stress: 0.35,
        loyalty: 0.8,
        stance: 'continuity_first',
        alive: true,
        inMeeting: true, // Core advisor - in meeting from start
      },
      cjcs: {
        id: 'cjcs' as AdvisorId,
        name: 'Gen. Patricia Hayes',
        role: 'Chairman of the Joint Chiefs of Staff',
        stress: 0.3,
        loyalty: 0.75,
        stance: 'measured_force',
        alive: true,
        inMeeting: true, // Core advisor - in meeting from start
      },
      dni: {
        id: 'dni' as AdvisorId,
        name: 'James Morrison',
        role: 'Director of National Intelligence',
        stress: 0.35,
        loyalty: 0.8,
        stance: 'verify_sources',
        alive: true,
        inMeeting: false, // Can be called in for intelligence briefing
      },
      park: {
        id: 'park' as AdvisorId,
        name: 'Dr. Yuki Tanaka',
        role: 'Director of Cyber Intelligence',
        stress: 0.4,
        loyalty: 0.75,
        stance: 'data_attribution',
        alive: true,
        inMeeting: false, // Can be called in later
      },
      counsel: {
        id: 'counsel' as AdvisorId,
        name: 'Katherine Walsh',
        role: 'White House Counsel',
        stress: 0.5,
        loyalty: 0.85,
        stance: 'legal_constraint',
        alive: true,
        inMeeting: false, // Can be called in later
      },
      fema: {
        id: 'fema' as AdvisorId,
        name: 'Michael Rivera',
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
      // Intelligence briefing with preamble
      {
        id: `msg_${Date.now()}_preamble`,
        timestamp: Date.now(),
        role: 'system',
        content: scenario.preamble || 'DEFCON RED initiated.',
        tMinus: initialTimeSeconds,
      },
      // Single advisor intro from Watch Officer (includes threat details)
      {
        id: `msg_${Date.now()}_walker_brief`,
        timestamp: Date.now() + 1000,
        role: 'advisor',
        from: 'walker',
        content: `${getSalutation(undefined, false)}, Lt. Cmdr. Torres, Situation Room Watch Officer. ${scenario.radarSignature}. We're tracking the object with all available sensors. Chicago is the projected impact point. ETA: ${Math.floor(initialTimeSeconds / 60)} minutes.`,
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
      cjcs: Infinity,
      dni: Infinity,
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
        // Calculate launchedAt so missile appears at correct position mid-flight
        launchedAt: Date.now() - (elapsedFlightTime * 1000),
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
        totalFlightTime: TOTAL_FLIGHT_TIME_SECONDS, // Fixed 31-minute flight time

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

    // Player message tracking for end stats
    playerMessages: [],
    deliveredScenarioEvents: [],
  };

  const runtimeSource = scenario.dslPackage ? 'dsl' : 'legacy-adapter';
  const runtimePackage = scenario.dslPackage || buildLegacyScenarioDslPackage(scenario);
  const runtimeInit = activateScenarioRuntime(state, runtimePackage, runtimeSource);
  if (!runtimeInit.success) {
    console.warn(`[RUNTIME INIT] ${runtimeInit.message}`);
  }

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
