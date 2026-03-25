import { redis } from '@devvit/web/server';
import { GameState, GameConfig, ChatMessage, GameOutcome } from '../../shared/types/api';
import { GenderPreference } from '../../shared/types/game';
import { createInitialState } from './scenarios';
import { resolveScenarioDefinition } from './scenarioCatalog';

// Session expires after 2 hours of inactivity
const SESSION_TTL_SECONDS = 7200;

/**
 * Generate a unique session ID
 */
export function generateSessionId(): string {
  return `game_${Date.now()}_${Math.random().toString(36).substring(7)}`;
}

/**
 * Get Redis key for session state
 */
function getStateKey(sessionId: string): string {
  return `session:${sessionId}:state`;
}

/**
 * Get Redis key for session config
 */
function getConfigKey(sessionId: string): string {
  return `session:${sessionId}:config`;
}

/**
 * Create a new game session
 */
export async function createSession(config: GameConfig): Promise<GameState> {
  const sessionId = generateSessionId();
  const scenario = await resolveScenarioDefinition(config.scenarioId);
  const state = createInitialState(sessionId, config, scenario);

  // Save state and config to Redis
  await Promise.all([
    redis.set(getStateKey(sessionId), JSON.stringify(state), {
      expiration: new Date(Date.now() + SESSION_TTL_SECONDS * 1000),
    }),
    redis.set(getConfigKey(sessionId), JSON.stringify(config), {
      expiration: new Date(Date.now() + SESSION_TTL_SECONDS * 1000),
    }),
  ]);

  return state;
}

/**
 * Load game state from Redis
 */
export async function loadState(sessionId: string): Promise<GameState | null> {
  const stateJson = await redis.get(getStateKey(sessionId));

  if (!stateJson) {
    return null;
  }

  try {
    return JSON.parse(stateJson) as GameState;
  } catch (error) {
    console.error(`Failed to parse game state for session ${sessionId}:`, error);
    return null;
  }
}

/**
 * Save game state to Redis
 */
export async function saveState(state: GameState): Promise<void> {
  await redis.set(getStateKey(state.sessionId), JSON.stringify(state), {
    expiration: new Date(Date.now() + SESSION_TTL_SECONDS * 1000),
  });
}

/**
 * Load game config from Redis
 */
export async function loadConfig(sessionId: string): Promise<GameConfig | null> {
  const configJson = await redis.get(getConfigKey(sessionId));

  if (!configJson) {
    return null;
  }

  try {
    return JSON.parse(configJson) as GameConfig;
  } catch (error) {
    console.error(`Failed to parse game config for session ${sessionId}:`, error);
    return null;
  }
}

/**
 * Add a message to the game state
 */
export async function addMessage(sessionId: string, message: ChatMessage): Promise<void> {
  const state = await loadState(sessionId);

  if (!state) {
    throw new Error(`Session ${sessionId} not found`);
  }

  state.messages.push(message);
  await saveState(state);
}

/**
 * Update game outcome
 */
export async function setOutcome(sessionId: string, outcome: GameOutcome): Promise<void> {
  const state = await loadState(sessionId);

  if (!state) {
    throw new Error(`Session ${sessionId} not found`);
  }

  state.outcome = outcome;
  state.clock.phase = 'ended';
  await saveState(state);
}

/**
 * Delete a game session
 */
export async function deleteSession(sessionId: string): Promise<void> {
  await Promise.all([
    redis.del(getStateKey(sessionId)),
    redis.del(getConfigKey(sessionId)),
  ]);
}

/**
 * Check if a session exists
 */
export async function sessionExists(sessionId: string): Promise<boolean> {
  const stateJson = await redis.get(getStateKey(sessionId));
  return stateJson !== null;
}

/**
 * Sanitize game state for client (remove scenario ground truth)
 */
export function sanitizeStateForClient(state: GameState): GameState {
  // Create a shallow copy
  const sanitized = { ...state };

  // Replace full scenario with only safe metadata
  sanitized.scenario = {
    ...state.scenario,
    // Keep only cosmetic info
    id: state.scenario.id,
    name: state.scenario.name,
    summary: state.scenario.summary,
    radarSignature: state.scenario.radarSignature,
    commsPatterns: state.scenario.commsPatterns,
    // REMOVE ground truth
    trueAttribution: 'CLASSIFIED' as any,
    intentionalAttack: false, // Don't reveal
    warheadArmed: false, // Don't reveal
    // Remove attribution timeline and events - these would give away the answer
    attributionTimeline: [],
    events: [],
    foreignPostureModifiers: {
      Russia: { alertBias: 0, hairTriggerMod: 0 },
      China: { alertBias: 0, hairTriggerMod: 0 },
      DPRK: { hairTriggerMod: 0 },
    },
  };

  // Keep runtime internals server-side until client wiring is implemented.
  sanitized.runtime = undefined;

  return sanitized;
}

/**
 * Get Redis key for user gender preference
 */
function getUserGenderKey(userId: string): string {
  return `user:${userId}:gender_preference`;
}

/**
 * Get user's gender preference from Redis
 * @param userId - Reddit user ID
 * @returns Gender preference or 'male' (default)
 */
export async function getUserGenderPreference(userId: string): Promise<GenderPreference> {
  const preference = await redis.get(getUserGenderKey(userId));

  if (!preference) {
    return 'male'; // Default to male
  }

  // Validate the preference
  if (preference === 'male' || preference === 'female' || preference === 'nonbinary') {
    return preference as GenderPreference;
  }

  console.warn(`Invalid gender preference for user ${userId}: ${preference}. Defaulting to male.`);
  return 'male';
}

/**
 * Set user's gender preference in Redis
 * @param userId - Reddit user ID
 * @param preference - Gender preference to store
 */
export async function setUserGenderPreference(
  userId: string,
  preference: GenderPreference
): Promise<void> {
  await redis.set(getUserGenderKey(userId), preference);
  console.log(`[GENDER PREFERENCE] Updated for user ${userId}: ${preference}`);
}
