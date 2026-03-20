import {
  AdvisorId,
  GamePhase,
  GameState,
  MissileStatus,
  ScenarioDefinition,
} from '../../src/shared/types/api';

const HARNESSED_SCENARIO: ScenarioDefinition = {
  id: 'rogue_dprk_slbm',
  name: 'Harness Scenario',
  summary: 'Synthetic scenario used for server test harness validation',
  trueAttribution: 'DPRK',
  intentionalAttack: false,
  warheadArmed: true,
  isRealThreat: true,
  warheadType: 'nuclear',
  briefingTitle: 'HARNESS ALERT',
  briefingText: 'Synthetic harness briefing',
  preamble: 'Harness preamble',
  threatLevel: 'CRITICAL',
  alertType: 'MISSILE_ALERT',
  radarSignature: 'Harness radar signature',
  commsPatterns: {
    DPRK: 'dark',
    Russia: 'watchful',
    China: 'watchful',
  },
  foreignPostureModifiers: {
    Russia: { alertBias: 0, hairTriggerMod: 0 },
    China: { alertBias: 0, hairTriggerMod: 0 },
    DPRK: { hairTriggerMod: 0 },
  },
  attributionTimeline: [],
  events: [],
};

const ALL_ADVISORS: AdvisorId[] = [
  'walker',
  'baerington',
  'brady',
  'secdef',
  'cjcs',
  'dni',
  'park',
  'counsel',
  'fema',
  'foreign',
];

const makeAdvisors = (): GameState['advisors'] => ({
  walker: {
    id: 'walker',
    name: 'Lt. Cmdr. Elena Torres',
    role: 'Situation Room Watch Officer',
    stress: 0.3,
    loyalty: 0.85,
    stance: 'facts_only',
    alive: true,
    inMeeting: true,
  },
  baerington: {
    id: 'baerington',
    name: 'Dr. Marcus Sullivan',
    role: 'National Security Advisor',
    stress: 0.4,
    loyalty: 0.75,
    stance: 'restraint_verify',
    alive: true,
    inMeeting: true,
  },
  brady: {
    id: 'brady',
    name: 'Gen. David Chen',
    role: 'STRATCOM Commander',
    stress: 0.25,
    loyalty: 0.65,
    stance: 'retaliate_now',
    alive: true,
    inMeeting: true,
  },
  secdef: {
    id: 'secdef',
    name: 'Robert Kimball',
    role: 'Secretary of Defense',
    stress: 0.35,
    loyalty: 0.8,
    stance: 'continuity_first',
    alive: true,
    inMeeting: true,
  },
  cjcs: {
    id: 'cjcs',
    name: 'Gen. Patricia Hayes',
    role: 'Chairman of the Joint Chiefs of Staff',
    stress: 0.3,
    loyalty: 0.76,
    stance: 'measured_force',
    alive: true,
    inMeeting: true,
  },
  dni: {
    id: 'dni',
    name: 'James Morrison',
    role: 'Director of National Intelligence',
    stress: 0.35,
    loyalty: 0.8,
    stance: 'verify_sources',
    alive: true,
    inMeeting: false,
  },
  park: {
    id: 'park',
    name: 'Dr. Yuki Tanaka',
    role: 'Director of Cyber Intelligence',
    stress: 0.4,
    loyalty: 0.75,
    stance: 'data_attribution',
    alive: true,
    inMeeting: false,
  },
  counsel: {
    id: 'counsel',
    name: 'Katherine Walsh',
    role: 'White House Counsel',
    stress: 0.45,
    loyalty: 0.85,
    stance: 'legal_constraint',
    alive: true,
    inMeeting: false,
  },
  fema: {
    id: 'fema',
    name: 'Michael Rivera',
    role: 'FEMA Administrator',
    stress: 0.45,
    loyalty: 0.72,
    stance: 'save_civilians',
    alive: true,
    inMeeting: false,
  },
  foreign: {
    id: 'foreign',
    name: 'Foreign Contact',
    role: 'International Communications',
    stress: 0.5,
    loyalty: 0.6,
    stance: 'de_escalate',
    alive: true,
    inMeeting: false,
  },
});

const makeLastBriefing = (): GameState['lastProactiveBriefing'] =>
  Object.fromEntries(ALL_ADVISORS.map((id) => [id, Infinity])) as GameState['lastProactiveBriefing'];

type HarnessStateOptions = {
  phase?: GamePhase;
  tMinusSeconds?: number;
  threatStatus?: MissileStatus;
};

export function createHarnessState(options: HarnessStateOptions = {}): GameState {
  const phase = options.phase ?? 'preImpact';
  const tMinusSeconds = options.tMinusSeconds ?? 1200;
  const threatStatus = options.threatStatus ?? 'inFlight';
  const now = Date.now();

  return {
    sessionId: 'harness_session',
    sessionStartedAt: now,
    clock: {
      tMinusSeconds,
      tickSeconds: 1,
      realTimePerTickMs: 1000,
      phase,
      lastTickAt: now,
    },
    scenario: HARNESSED_SCENARIO,
    threatTracks: [
      {
        id: 'track_primary',
        trackId: 'track_primary',
        description: 'Harness threat track',
        etaToImpactSeconds: Math.max(0, tMinusSeconds),
        confidenceLaunchOrigin: { DPRK: 0.6, Russia: 0.2, China: 0.2 },
        warheadAssessment: 'probable_nuclear',
        interceptStatus: threatStatus === 'intercepted' ? 'success' : 'none',
      },
    ],
    usPosture: {
      defcon: { STRATCOM: 2, NORTHCOM: 2 },
      continuity: {
        presidentLocation: 'White House Situation Room',
        cabinetEvacuating: false,
      },
      thaadDeployed: false,
      interceptBases: [
        {
          id: 'fort_greely',
          name: 'Fort Greely',
          location: { lat: 64.9, lon: -147.5 },
          type: 'GBI',
          totalInterceptors: 40,
          availableInterceptors: 40,
          maxRange: 5500,
          interceptAltitude: { min: 150, max: 1200 },
        },
      ],
      interceptZones: [
        {
          baseId: 'fort_greely',
          center: { lat: 60.0, lon: -140.0 },
          radius: 2500,
          isActive: true,
          canIntercept: true,
        },
      ],
    },
    foreignPosture: {
      Russia: { hotlineStatus: 'available', nuclearAlertLevel: 'elevated', hairTrigger: 0.3, isAlly: false },
      China: { hotlineStatus: 'available', nuclearAlertLevel: 'elevated', hairTrigger: 0.25, isAlly: false },
      DPRK: { hotlineStatus: 'available', commsStatus: 'dark', hairTrigger: 0.7, isAlly: false },
      Iran: { hotlineStatus: 'available', nuclearAlertLevel: 'normal', hairTrigger: 0.6, isAlly: false },
      UK: { hotlineStatus: 'available', isAlly: true },
      Canada: { hotlineStatus: 'available', isAlly: true },
      Australia: { hotlineStatus: 'available', isAlly: true },
      NewZealand: { hotlineStatus: 'available', isAlly: true },
      France: { hotlineStatus: 'available', isAlly: true },
      NATO: { hotlineStatus: 'available', isAlly: true },
      Israel: { hotlineStatus: 'available', isAlly: true },
      Japan: { hotlineStatus: 'available', isAlly: true },
      SouthKorea: { hotlineStatus: 'available', isAlly: true },
    },
    domestic: {
      publicAlerted: false,
      panicLevel: 0.2,
      cabinetLoyalty: 0.8,
      evacuationOrdered: false,
      cogActivated: false,
    },
    advisors: makeAdvisors(),
    messages: [],
    eventLog: [],
    pendingOrders: [],
    activeHotlines: [],
    nuclearAuth: {
      launchCode: 'H7K3M2NP',
      codeExpiry: tMinusSeconds - 300,
    },
    lastProactiveBriefing: makeLastBriefing(),
    deliveredScenarioEvents: [],
    missiles: [
      {
        id: 'missile_threat_primary',
        type: 'threat',
        country: 'Unknown',
        launchedAt: now - 300000,
        launchedAtTMinus: tMinusSeconds,
        origin: { lat: 42, lon: 130, uncertainty: 2000 },
        target: { lat: 41.8781, lon: -87.6298 },
        timeToImpact: Math.max(0, tMinusSeconds),
        totalFlightTime: 1860,
        status: threatStatus,
        warheadAssessment: 'nuclear',
        confidenceLaunchOrigin: { DPRK: 0.6, Russia: 0.2, China: 0.2 },
        description: 'Harness inbound threat',
      },
    ],
  };
}

export function cloneHarnessState(state: GameState): GameState {
  return structuredClone(state);
}
