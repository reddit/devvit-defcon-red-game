// ============================================================================
// GAME STATE TYPES
// ============================================================================

export type GamePhase = 'preImpact' | 'terminalMode' | 'postImpact' | 'cinematicSequence' | 'ended';

export type AdvisorId =
  | 'walker'       // Situation Room Watch Officer
  | 'baerington'   // Deputy National Security Advisor
  | 'brady'        // STRATCOM Commander
  | 'secdef'       // Secretary of Defense
  | 'park'         // Cyber/SIGINT Director
  | 'counsel'      // White House Counsel
  | 'fema'         // FEMA Director
  | 'foreign';     // Foreign Leader Contact

export type OrderType =
  | 'SET_DEFCON'
  | 'AUTHORIZE_INTERCEPT'
  | 'WARN_PUBLIC'
  | 'OPEN_HOTLINE'
  | 'LAUNCH_RETALIATION'
  | 'EVACUATE_CITY'
  | 'AUTHORIZE_CONTINUITY'
  | 'RECALL_BOMBERS'
  | 'CONVENTIONAL_STRIKE'
  | 'DEPLOY_THAAD'
  | 'CANCEL_ORDER'
  | 'REQUEST_INTEL'
  | 'CONSULT_CABINET';

export type MessageRole = 'advisor' | 'player' | 'system';

// ============================================================================
// CLOCK & TIMING
// ============================================================================

export interface Clock {
  tMinusSeconds: number;
  tickSeconds: number;
  realTimePerTickMs: number;
  phase: GamePhase;
  lastTickAt?: number;
}

// ============================================================================
// SCENARIO
// ============================================================================

export type ScenarioId =
  | 'rogue_dprk_slbm'
  | 'russian_false_flag'
  | 'pla_tech_demo'
  | 'iranian_proxy'
  | 'cyber_spoof'
  | 'us_accident';

export interface ScenarioDefinition {
  id: ScenarioId;
  name: string;
  summary: string;
  trueAttribution: 'DPRK' | 'Russia' | 'China' | 'Iran' | 'None' | 'USA';
  intentionalAttack: boolean; // false for accidents/tests gone wrong
  warheadArmed: boolean; // will it actually detonate?
  isRealThreat: boolean; // false for sensor glitches, space debris, etc.
  warheadType: 'nuclear' | 'conventional' | 'none' | 'unknown'; // none = false alarm

  // Behavioral modifiers
  radarSignature: string;
  commsPatterns: {
    DPRK: string;
    Russia: string;
    China: string;
  };
  foreignPostureModifiers: {
    Russia: { alertBias: number; hairTriggerMod: number };
    China: { alertBias: number; hairTriggerMod: number };
    DPRK: { hairTriggerMod: number };
  };

  // Attribution evolution - how confidence changes over time
  attributionTimeline: Array<{
    atTMinus: number; // when this update triggers
    confidenceUpdates: Record<string, number>; // new confidence values
    intelBrief?: string; // what Walker would say
  }>;

  // Scenario-specific events
  events: Array<{
    atTMinus: number;
    description: string;
    triggerAdvisorComment?: AdvisorId;
  }>;
}

// ============================================================================
// MISSILE TRACKING
// ============================================================================

export type MissileType = 'threat' | 'intercept' | 'nuclear_strike';
export type MissileCountry = 'USA' | 'Russia' | 'China' | 'DPRK' | 'Iran' | 'Unknown';
export type MissileStatus = 'inFlight' | 'intercepted' | 'impacted' | 'failed';

export interface Missile {
  id: string;
  type: MissileType;
  country: MissileCountry;
  launchedAt: number; // timestamp
  launchedAtTMinus: number; // T-minus when launched

  // Origin can be precise or uncertain region
  origin: { lat: number; lon: number; uncertainty?: number };
  target: { lat: number; lon: number };

  timeToImpact: number; // seconds remaining
  totalFlightTime: number; // total flight time for progress calculation

  status: MissileStatus;
  warheadAssessment?: 'nuclear' | 'conventional' | 'unknown';

  // For intercepts
  targetMissileId?: string; // which missile this intercept is targeting
  interceptResult?: 'success' | 'failure';

  // Attribution confidence (for threat missiles)
  confidenceLaunchOrigin?: Record<string, number>;
  description?: string;
}

// ============================================================================
// THREAT & POSTURE (LEGACY - will be deprecated)
// ============================================================================

export interface ThreatTrack {
  id?: string; // Added for compatibility
  trackId: string;
  description: string;
  etaToImpactSeconds: number;
  confidenceLaunchOrigin: Record<string, number>;
  warheadAssessment: string;
  interceptStatus: 'none' | 'pending' | 'launched' | 'success' | 'failure';
}

export interface USPosture {
  defcon: {
    STRATCOM: number;
    NORTHCOM: number;
  };
  continuity: {
    presidentLocation: string;
    cabinetEvacuating: boolean;
  };
  thaadDeployed: boolean; // THAAD missile defense system
}

export interface ForeignPosture {
  Russia: {
    nuclearAlertLevel: string;
    hairTrigger: number;
    hotlineStatus: 'available' | 'contacted' | 'closed';
    lastMessage?: string;
  };
  China: {
    nuclearAlertLevel: string;
    hairTrigger: number;
    hotlineStatus: 'available' | 'contacted' | 'closed';
    lastMessage?: string;
  };
  DPRK: {
    commsStatus: string;
    hairTrigger: number;
  };
}

// ============================================================================
// ADVISORS
// ============================================================================

export interface Advisor {
  id: AdvisorId;
  name: string;
  role: string;
  stress: number;
  loyalty: number;
  stance: string;
  alive: boolean;
  inMeeting: boolean; // Whether this advisor is currently in the conference call
}

// ============================================================================
// DOMESTIC STATE
// ============================================================================

export interface Domestic {
  publicAlerted: boolean;
  panicLevel: number;
  cabinetLoyalty: number;
  evacuationOrdered: boolean;
  cogActivated: boolean; // Continuity of Government
}

// ============================================================================
// MESSAGES & CHAT
// ============================================================================

export interface ChatMessage {
  id: string;
  timestamp: number;
  role: MessageRole;
  from?: string; // advisor ID or 'player' or 'system'
  content: string;
  tMinus?: number; // snapshot of time when message was created
  conversationId?: string; // for threading
  replyTo?: string[]; // IDs of messages being replied to
  isHotlineMessage?: boolean; // True if this message is from/to a hotline
  hotlineCountry?: 'Russia' | 'China' | 'DPRK'; // Which country this hotline message is with
}

export interface HotlineDialogue {
  country: 'Russia' | 'China' | 'DPRK';
  openedAt: number; // T-minus when opened
  closedAt?: number;
  messages: Array<{
    id: string;
    role: 'player' | 'foreign';
    content: string;
    tMinus: number;
    timestamp: number;
  }>;
}

// ============================================================================
// ORDERS
// ============================================================================

export interface Order {
  orderType: OrderType;
  payload: Record<string, unknown>;
  timestamp: number;
}

export interface PendingOrder {
  id: string;
  order: Order;
  proposedAt: number; // T-minus when proposed
  requiresConfirmation: boolean;
  requiresAuthCode: boolean; // for nuclear orders
  advisorReactions: Array<{
    advisor: AdvisorId;
    stance: 'support' | 'oppose' | 'neutral';
    message: string;
  }>;
}

export interface NuclearAuthentication {
  launchCode: string; // "the biscuit" - shown to player for nuclear authentication
  codeExpiry: number; // changes periodically for realism
}

// ============================================================================
// GAME OUTCOME
// ============================================================================

export interface GameOutcome {
  chicagoOutcome: 'safe' | 'partial' | 'nuclear_detonation';
  retaliationType: 'none' | 'conventional' | 'nuclear';
  globalWar: boolean;
  continuityPreserved: boolean;
  removedFromPower: boolean;
  summaryText: string;

  // Endgame metadata
  threatType?: 'real' | 'false_alarm' | 'unknown';
  resolutionTime?: number; // T-minus when threat was resolved (intercept/discovered false alarm)
  resolutionMethod?: 'intercept' | 'false_alarm' | 'impact';
  terminalActions?: string[]; // Actions taken during terminal mode
}

// ============================================================================
// MAIN GAME STATE
// ============================================================================

export interface GameState {
  sessionId: string;
  clock: Clock;
  scenario: ScenarioDefinition; // Full scenario definition (hidden from client)
  threatTracks: ThreatTrack[];
  usPosture: USPosture;
  foreignPosture: ForeignPosture;
  domestic: Domestic;
  advisors: Record<AdvisorId, Advisor>;
  messages: ChatMessage[];
  eventLog: string[];
  outcome?: GameOutcome;

  // V2 additions
  pendingOrders: PendingOrder[];
  activeHotlines: HotlineDialogue[];
  nuclearAuth: NuclearAuthentication;
  lastProactiveBriefing: Record<AdvisorId, number>; // T-minus when each advisor last spoke proactively
  terminalModeTimer?: number; // Seconds remaining in terminal mode (120s)
  postImpactTimer?: number; // Seconds remaining in post-impact phase (120s)
  deliveredAttributionUpdates?: number[]; // T-minus values of delivered attribution updates (prevents duplicates)

  // V3 - Unified missile tracking (replaces threatTracks, usLaunches, interceptLaunches)
  missiles: Missile[]; // All missiles (threats, intercepts, US launches) in one unified array
  usLaunches?: Array<{
    id: string;
    target: string;
    launchedAt: number; // timestamp
    launchedAtTMinus: number; // T-minus when launched
    timeToImpact: number; // seconds (starts at ~1800 for ICBM)
  }>;
  interceptLaunches?: Array<{
    id: string;
    launchedAt: number; // timestamp
    launchedAtTMinus: number; // T-minus when launched
    timeToImpact: number; // seconds to intercept (starts at ~90s for GBI)
    status: 'inFlight' | 'success' | 'failure'; // resolution status
    threatTrackId: string; // which threat this is intercepting
  }>;
  lastCabinetConsult?: number; // T-minus when cabinet was last consulted
}

// ============================================================================
// CONFIG
// ============================================================================

export interface GameConfig {
  initialTimeToImpactMinutes: number;
  scenarioId?: string;
}

// ============================================================================
// API REQUEST/RESPONSE TYPES
// ============================================================================

export interface StartGameRequest {
  config: GameConfig;
}

export interface StartGameResponse {
  sessionId: string;
  state: GameState;
}

export interface GameStatusResponse {
  state: GameState;
}

export interface SubmitOrderRequest {
  sessionId: string;
  order: Order;
}

export interface SubmitOrderResponse {
  success: boolean;
  message?: string;
}

export interface TickRequest {
  sessionId: string;
}

export interface TickResponse {
  state: GameState;
}

export interface ChatRequest {
  sessionId: string;
  advisor: AdvisorId;
  question: string;
}

export interface ChatResponse {
  message: ChatMessage;
}
