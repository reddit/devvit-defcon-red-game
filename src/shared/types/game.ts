// ============================================================================
// GAME STATE TYPES
// ============================================================================

export type GamePhase = 'preImpact' | 'postImpact' | 'ended';

export type AdvisorId = 'walker' | 'baerington' | 'brady';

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
// THREAT & POSTURE
// ============================================================================

export interface ThreatTrack {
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
}

// ============================================================================
// DOMESTIC STATE
// ============================================================================

export interface Domestic {
  publicAlerted: boolean;
  panicLevel: number;
  cabinetLoyalty: number;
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
  postImpactTimer?: number; // Seconds remaining in post-impact phase (120s)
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
