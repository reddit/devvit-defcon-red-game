// ============================================================================
// GAME STATE TYPES
// ============================================================================

export type GamePhase = 'preImpact' | 'postImpact' | 'ended';

export type AdvisorId = 'walker' | 'baerington' | 'brady';

export type OrderType =
  | 'SET_DEFCON'
  | 'AUTHORIZE_INTERCEPT'
  | 'WARN_PUBLIC'
  | 'OPEN_HOTLINE';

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

export interface Scenario {
  id: string;
  trueAttribution: string;
  publicAttributionGuess: Record<string, number>;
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
}

// ============================================================================
// ORDERS
// ============================================================================

export interface Order {
  orderType: OrderType;
  payload: Record<string, unknown>;
  timestamp: number;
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
  scenario: Scenario;
  threatTracks: ThreatTrack[];
  usPosture: USPosture;
  foreignPosture: ForeignPosture;
  domestic: Domestic;
  advisors: Record<AdvisorId, Advisor>;
  messages: ChatMessage[];
  eventLog: string[];
  outcome?: GameOutcome;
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
