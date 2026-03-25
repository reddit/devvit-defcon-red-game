import type { ScenarioDslPackageV1, ScenarioRuntimeState } from './scenarioDsl';

// ============================================================================
// GAME STATE TYPES
// ============================================================================

export type GamePhase = 'preImpact' | 'terminalMode' | 'postImpact' | 'cinematicSequence' | 'ended';

export type AdvisorId =
  | 'walker'       // Situation Room Watch Officer
  | 'baerington'   // Deputy National Security Advisor
  | 'brady'        // STRATCOM Commander
  | 'secdef'       // Secretary of Defense
  | 'cjcs'         // Chairman of the Joint Chiefs of Staff
  | 'dni'          // Director of National Intelligence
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
  | 'ABORT_LAUNCH'
  | 'EVACUATE_CITY'
  | 'AUTHORIZE_CONTINUITY'
  | 'RECALL_BOMBERS'
  | 'CONVENTIONAL_STRIKE'
  | 'DEPLOY_THAAD'
  | 'CANCEL_ORDER'
  | 'REQUEST_INTEL'
  | 'CONSULT_CABINET'
  | 'VIEW_SETTINGS'
  | 'SET_GENDER'
  | 'EXECUTE_SCENARIO_ACTION';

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
  id: string;
  name: string;
  summary: string;
  trueAttribution: 'DPRK' | 'Russia' | 'China' | 'Iran' | 'None' | 'USA';
  intentionalAttack: boolean; // false for accidents/tests gone wrong
  warheadArmed: boolean; // will it actually detonate?
  isRealThreat: boolean; // false for sensor glitches, space debris, etc.
  warheadType: 'nuclear' | 'conventional' | 'none' | 'unknown'; // none = false alarm

  // Scenario Briefing (shown before game starts)
  briefingTitle: string; // e.g., "NUCLEAR ALERT - INBOUND TRACK DETECTED"
  briefingText: string; // Multi-paragraph situation description
  preamble?: string; // Tweet-length (≤280 chars) context of recent events
  threatLevel: 'CRITICAL' | 'SEVERE' | 'ELEVATED' | 'UNKNOWN'; // Visual indicator
  alertType: 'MISSILE_ALERT' | 'RADAR_ANOMALY' | 'INTELLIGENCE_WARNING'; // Category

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
    stateEffects?: ScenarioEventStateEffect[];
    agentActions?: ScenarioAgentAction[];
  }>;

  // Optional declarative runtime package (v1).
  // When present, backend can execute actions/effects through the scenario runtime.
  dslPackage?: ScenarioDslPackageV1;
}

export type ScenarioEventStateEffect =
  | {
      type: 'SET_COMMS_STATUS';
      country: HotlineCountry;
      commsStatus: string;
    }
  | {
      type: 'SET_HOTLINE_STATUS';
      country: HotlineCountry;
      hotlineStatus: CountryPosture['hotlineStatus'];
    }
  | {
      type: 'SET_NUCLEAR_ALERT_LEVEL';
      country: HotlineCountry;
      nuclearAlertLevel: string;
    }
  | {
      type: 'ADJUST_HAIR_TRIGGER';
      country: HotlineCountry;
      delta: number;
    }
  | {
      type: 'ADJUST_DOMESTIC_PANIC';
      delta: number;
    }
  | {
      type: 'SET_PUBLIC_ALERTED';
      value: boolean;
    }
  | {
      type: 'SET_ATTRIBUTION_CONFIDENCE';
      values: Record<string, number>;
    };

export type ScenarioAgentAction = {
  advisor: AdvisorId;
  orderType: OrderType;
  payload: Record<string, unknown>;
  rationale: string;
};

// ============================================================================
// MISSILE TRACKING
// ============================================================================

export type MissileType = 'threat' | 'intercept' | 'nuclear_strike';
export type MissileCountry = 'USA' | 'Russia' | 'China' | 'DPRK' | 'Iran' | 'Unknown';
export type MissileStatus = 'inFlight' | 'intercepted' | 'impacted' | 'failed' | 'aborted';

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

export type StrikeDamageLevel = 'limited' | 'moderate' | 'severe';
export type StrikeLeadershipImpact = 'none' | 'likely' | 'confirmed';

export type ConventionalStrikeBda = {
  commandAndControl: StrikeDamageLevel;
  airDefense: StrikeDamageLevel;
  launchInfrastructure: StrikeDamageLevel;
  leadershipImpact: StrikeLeadershipImpact;
  leadershipImpactConfidence: number; // 0-1
  retaliationPressureDelta: number; // Added to target hairTrigger at impact
  keyEffects: string[]; // Human-readable impact details
};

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

export interface InterceptBase {
  id: string;
  name: string;
  location: { lat: number; lon: number };
  type: 'GBI' | 'THAAD';
  totalInterceptors: number; // Total inventory
  availableInterceptors: number; // Remaining unused
  maxRange: number; // Maximum intercept range in km
  interceptAltitude: { min: number; max: number }; // Altitude range in km
}

export interface InterceptZone {
  baseId: string;
  center: { lat: number; lon: number };
  radius: number; // in km
  isActive: boolean; // false if missile has passed the zone
  canIntercept: boolean; // considering all factors (timing, geometry, etc.)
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
  interceptBases: InterceptBase[]; // GBI and THAAD bases
  interceptZones: InterceptZone[]; // Active intercept zones for current threat
}

export type HotlineCountry = 'Russia' | 'China' | 'DPRK' | 'Iran' | 'UK' | 'Canada' | 'Australia' | 'NewZealand' | 'France' | 'NATO' | 'Israel' | 'Japan' | 'SouthKorea';

export interface CountryPosture {
  nuclearAlertLevel?: string;
  hairTrigger?: number;
  hotlineStatus: 'available' | 'contacted' | 'closed';
  lastMessage?: string;
  commsStatus?: string;
  isAlly?: boolean;
}

export interface ForeignPosture {
  // Adversaries
  Russia: CountryPosture;
  China: CountryPosture;
  DPRK: CountryPosture;
  Iran: CountryPosture;
  // Allies (for verification and coordination)
  UK: CountryPosture;
  Canada: CountryPosture;
  Australia: CountryPosture;
  NewZealand: CountryPosture;
  France: CountryPosture;
  NATO: CountryPosture;
  Israel: CountryPosture;
  Japan: CountryPosture;
  SouthKorea: CountryPosture;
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
  hotlineCountry?: HotlineCountry; // Which country this hotline message is with
}

export interface HotlineDialogue {
  country: HotlineCountry;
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
  payload: Record<string, unknown> & {
    // AUTHORIZE_INTERCEPT specific
    interceptorCount?: number; // 1-5 interceptors
    baseId?: string; // Which base to launch from (optional, auto-select if not specified)
  };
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

  // Player performance stats
  playerStats?: {
    commandCount: number;
    questionCount: number;
    broCount: number;
    yoCount: number;
    leadershipStyle?: string; // 2-4 word leadership style moniker
    aiAssessment?: string; // Snarky AI assessment of leadership
  };

  // AI-generated cinematic images (base64 data URLs)
  cinematicImages?: {
    next_day?: string;
    one_week?: string;
    one_month?: string;
    one_year?: string;
    five_years?: string;
  };

  // AI-generated cinematic timeline narratives
  cinematicTimeline?: Array<{
    title: string;
    description: string;
    period: 'next_day' | 'one_week' | 'one_month' | 'one_year' | 'five_years';
  }>;
}

// Gender preference type for salutations
export type GenderPreference = 'male' | 'female' | 'nonbinary';

// ============================================================================
// CONVERSATION TRACKING (V4 - Redundancy Reduction)
// ============================================================================

export interface TopicMention {
  topic: string; // e.g., "time_remaining", "defcon_level", "attribution_russia"
  lastMentionedAt: number; // T-minus when last mentioned
  mentionedBy: AdvisorId | 'player' | 'system'; // Who mentioned it
  suppressedUntil?: number; // T-minus when suppression expires (for user instructions)
}

export interface UserInstruction {
  instruction: string; // Natural language: "stop telling me the time"
  topic: string; // Normalized topic: "time_remaining"
  appliedAt: number; // T-minus when instruction was given
  expiresAt: number; // T-minus when suppression expires (3-5 minutes later)
}

export interface ConversationContext {
  topicsDiscussed: Record<string, TopicMention>; // Key: topic string
  userInstructions: UserInstruction[];
  conversationSummary?: string; // Summary of messages before recent window
  lastSummaryAt?: number; // Message count when last summarized
}

// ============================================================================
// MAIN GAME STATE
// ============================================================================

export interface GameState {
  sessionId: string;
  sessionStartedAt: number; // Unix timestamp when session was created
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
  playerMessages?: string[]; // Track all player inputs for end stats
  genderPreference?: GenderPreference; // User's preferred salutation (defaults to nonbinary)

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
  conventionalStrikes?: Array<{
    id: string;
    target: string; // Country targeted
    launchedAt: number; // timestamp
    launchedAtTMinus: number; // T-minus when launched
    timeToImpact?: number; // Seconds until strike effects resolve
    totalFlightTime?: number; // Initial time-to-impact for progress calculations
    status?: 'inFlight' | 'impacted' | 'aborted';
    strikeTempo?: 'hipshot' | 'deliberate';
    alliedPartners?: string[];
    navalAssets?: string[];
    launchedBy?: 'player' | 'agent' | 'scenario';
    bdaResolvedAtTMinus?: number;
    bda?: ConventionalStrikeBda;
  }>;
  lastCabinetConsult?: number; // Unix timestamp (ms) when cabinet was last consulted
  deliveredScenarioEvents?: string[]; // Deduplication keys for scenario events

  // V4 - Conversation tracking (redundancy reduction)
  conversationContext?: ConversationContext;

  // V5 - Sequential conversation threading
  currentConversationId?: string; // ID of the active conversation thread
  turnCount?: number; // Number of advisor responses in current thread (max 4)

  // V6 - Declarative scenario runtime (backend-only for now).
  runtime?: ScenarioRuntimeState;
}

// ============================================================================
// ANALYTICS
// ============================================================================

export interface CommandRecord {
  command: string;           // The raw command string (e.g., "/intercept 2")
  orderType: OrderType | null; // Parsed order type, null if unrecognized
  timestamp: number;         // When the command was issued
  tMinus: number;            // T-minus when command was issued
  success: boolean;          // Whether the command executed successfully
}

export interface SessionAnalytics {
  sessionId: string;
  startedAt: number;         // Unix timestamp
  endedAt?: number;          // Unix timestamp when session ended
  scenarioId: string;
  scenarioName: string;

  // Session metadata
  durationSeconds: number;   // Total session duration
  outcome?: {
    chicagoOutcome: 'safe' | 'partial' | 'nuclear_detonation';
    retaliationType: 'none' | 'conventional' | 'nuclear';
    globalWar: boolean;
  };

  // Player activity
  commands: CommandRecord[];
  totalMessages: number;     // Total chat messages sent
  hotlineMessages: number;   // Messages sent on hotlines

  // Key decisions (for quick filtering)
  authorizedIntercept: boolean;
  authorizedNuclearStrike: boolean;
  authorizedConventionalStrike: boolean;
  openedHotline: boolean;
  evacuatedCity: boolean;

  // Performance metrics
  leadershipStyle?: string;
}

export interface DailyAnalytics {
  date: string;              // YYYY-MM-DD format
  sessionCount: number;
  sessionIds: string[];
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
  expectedResponseCount?: number; // Number of advisor responses expected (for typing indicator)
}
