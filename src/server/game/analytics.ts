/**
 * Analytics storage and retrieval
 * Stores session analytics to Redis for admin viewing
 */

import { GameState, SessionAnalytics, CommandRecord, DailyAnalytics, OrderType } from '../../shared/types/game';

// Redis key prefixes
const ANALYTICS_PREFIX = 'analytics:session:';
const DAILY_PREFIX = 'analytics:daily:';
const COMMANDS_KEY = 'analytics:commands:'; // Per-session command tracking

// In-memory command tracking during session
const sessionCommands: Map<string, CommandRecord[]> = new Map();

/**
 * Track a command issued during a session
 * Call this whenever a command is processed
 */
export function trackCommand(
  sessionId: string,
  command: string,
  orderType: OrderType | null,
  tMinus: number,
  success: boolean
): void {
  if (!sessionCommands.has(sessionId)) {
    sessionCommands.set(sessionId, []);
  }

  sessionCommands.get(sessionId)!.push({
    command,
    orderType,
    timestamp: Date.now(),
    tMinus,
    success,
  });
}

/**
 * Get commands tracked for a session
 */
export function getSessionCommands(sessionId: string): CommandRecord[] {
  return sessionCommands.get(sessionId) || [];
}

/**
 * Build session analytics from game state
 * Call this when a session ends
 */
export function buildSessionAnalytics(
  sessionId: string,
  state: GameState,
  startedAt: number
): SessionAnalytics {
  const commands = getSessionCommands(sessionId);
  const now = Date.now();

  // Count messages
  const playerMessages = state.messages.filter(m => m.role === 'player');
  const hotlineMessages = state.messages.filter(m => m.isHotlineMessage && m.role === 'player');

  // Detect key decisions from commands
  const authorizedIntercept = commands.some(c => c.orderType === 'AUTHORIZE_INTERCEPT' && c.success);
  const authorizedNuclearStrike = commands.some(c => c.orderType === 'LAUNCH_RETALIATION' && c.success);
  const authorizedConventionalStrike = commands.some(c => c.orderType === 'CONVENTIONAL_STRIKE' && c.success);
  const openedHotline = commands.some(c => c.orderType === 'OPEN_HOTLINE' && c.success);
  const evacuatedCity = commands.some(c => c.orderType === 'EVACUATE_CITY' && c.success);

  const analytics: SessionAnalytics = {
    sessionId,
    startedAt,
    endedAt: now,
    scenarioId: state.scenario.id,
    scenarioName: state.scenario.name,
    durationSeconds: Math.floor((now - startedAt) / 1000),
    commands,
    totalMessages: playerMessages.length,
    hotlineMessages: hotlineMessages.length,
    authorizedIntercept,
    authorizedNuclearStrike,
    authorizedConventionalStrike,
    openedHotline,
    evacuatedCity,
    leadershipStyle: state.outcome?.playerStats?.leadershipStyle,
  };

  // Add outcome if available
  if (state.outcome) {
    analytics.outcome = {
      chicagoOutcome: state.outcome.chicagoOutcome,
      retaliationType: state.outcome.retaliationType,
      globalWar: state.outcome.globalWar,
    };
  }

  return analytics;
}

/**
 * Save session analytics to Redis
 */
export async function saveSessionAnalytics(
  redis: { set: (key: string, value: string) => Promise<void>; get: (key: string) => Promise<string | null | undefined> },
  analytics: SessionAnalytics,
  postId?: string
): Promise<void> {
  const key = `${ANALYTICS_PREFIX}${analytics.sessionId}`;
  await redis.set(key, JSON.stringify(analytics));

  // Update daily analytics
  const date = new Date(analytics.startedAt).toISOString().split('T')[0];
  await updateDailyAnalytics(redis, date, analytics.sessionId);

  // Update post-specific stats if postId is provided
  if (postId) {
    await updatePostStats(redis, postId, analytics);
  }

  // Clean up in-memory tracking
  sessionCommands.delete(analytics.sessionId);

  console.log(`[ANALYTICS] Saved session ${analytics.sessionId} (${analytics.commands.length} commands)${postId ? ` for post ${postId}` : ''}`);
}

/**
 * Update daily analytics with a new session
 */
async function updateDailyAnalytics(
  redis: { set: (key: string, value: string) => Promise<void>; get: (key: string) => Promise<string | null | undefined> },
  date: string,
  sessionId: string
): Promise<void> {
  const key = `${DAILY_PREFIX}${date}`;
  const existing = await redis.get(key);

  let daily: DailyAnalytics;
  if (existing) {
    daily = JSON.parse(existing);
    if (!daily.sessionIds.includes(sessionId)) {
      daily.sessionIds.push(sessionId);
      daily.sessionCount = daily.sessionIds.length;
    }
  } else {
    daily = {
      date,
      sessionCount: 1,
      sessionIds: [sessionId],
    };
  }

  await redis.set(key, JSON.stringify(daily));
}

/**
 * Get session analytics by ID
 */
export async function getSessionAnalytics(
  redis: { get: (key: string) => Promise<string | null | undefined> },
  sessionId: string
): Promise<SessionAnalytics | null> {
  const key = `${ANALYTICS_PREFIX}${sessionId}`;
  const data = await redis.get(key);
  if (!data) return null;
  return JSON.parse(data);
}

/**
 * Get daily analytics for a specific date
 */
export async function getDailyAnalytics(
  redis: { get: (key: string) => Promise<string | null | undefined> },
  date: string
): Promise<DailyAnalytics | null> {
  const key = `${DAILY_PREFIX}${date}`;
  const data = await redis.get(key);
  if (!data) return null;
  return JSON.parse(data);
}

/**
 * Get analytics for a date range
 */
export async function getAnalyticsRange(
  redis: { get: (key: string) => Promise<string | null | undefined> },
  startDate: string,
  endDate: string
): Promise<DailyAnalytics[]> {
  const results: DailyAnalytics[] = [];
  const start = new Date(startDate);
  const end = new Date(endDate);

  for (let d = start; d <= end; d.setDate(d.getDate() + 1)) {
    const date = d.toISOString().split('T')[0];
    const daily = await getDailyAnalytics(redis, date);
    if (daily) {
      results.push(daily);
    }
  }

  return results;
}

/**
 * Get all session analytics for a specific date
 */
export async function getSessionsForDate(
  redis: { get: (key: string) => Promise<string | null | undefined> },
  date: string
): Promise<SessionAnalytics[]> {
  const daily = await getDailyAnalytics(redis, date);
  if (!daily) return [];

  const sessions: SessionAnalytics[] = [];
  for (const sessionId of daily.sessionIds) {
    const session = await getSessionAnalytics(redis, sessionId);
    if (session) {
      sessions.push(session);
    }
  }

  return sessions;
}

/**
 * Get recent sessions (last N days)
 */
export async function getRecentSessions(
  redis: { get: (key: string) => Promise<string | null | undefined> },
  days: number = 7
): Promise<{ daily: DailyAnalytics[]; totalSessions: number }> {
  const daily: DailyAnalytics[] = [];
  let totalSessions = 0;

  for (let i = 0; i < days; i++) {
    const date = new Date();
    date.setDate(date.getDate() - i);
    const dateStr = date.toISOString().split('T')[0];
    const analytics = await getDailyAnalytics(redis, dateStr);
    if (analytics) {
      daily.push(analytics);
      totalSessions += analytics.sessionCount;
    }
  }

  return { daily, totalSessions };
}

// Post-specific stats key prefix
const POST_STATS_PREFIX = 'analytics:stats:';

export interface PostStats {
  totalSessions: number;
  nuclearWars: number;
  chicagoSaved: number;
  chicagoDestroyed: number;
}

// Legacy alias for compatibility
export type GlobalStats = PostStats;

/**
 * Get the Redis key for post-specific stats
 */
function getPostStatsKey(postId: string): string {
  return `${POST_STATS_PREFIX}${postId}`;
}

/**
 * Update stats for a specific post when a session ends
 */
export async function updatePostStats(
  redis: { set: (key: string, value: string) => Promise<void>; get: (key: string) => Promise<string | null | undefined> },
  postId: string,
  analytics: SessionAnalytics
): Promise<void> {
  const key = getPostStatsKey(postId);
  const existing = await redis.get(key);

  let stats: PostStats = existing ? JSON.parse(existing) : {
    totalSessions: 0,
    nuclearWars: 0,
    chicagoSaved: 0,
    chicagoDestroyed: 0,
  };

  stats.totalSessions++;

  if (analytics.outcome) {
    if (analytics.outcome.globalWar) {
      stats.nuclearWars++;
    }
    if (analytics.outcome.chicagoOutcome === 'safe') {
      stats.chicagoSaved++;
    } else if (analytics.outcome.chicagoOutcome === 'nuclear_detonation') {
      stats.chicagoDestroyed++;
    }
  }

  await redis.set(key, JSON.stringify(stats));
}

/**
 * Get stats for a specific post
 */
export async function getPostStats(
  redis: { get: (key: string) => Promise<string | null | undefined> },
  postId: string
): Promise<PostStats> {
  const key = getPostStatsKey(postId);
  const data = await redis.get(key);

  if (!data) {
    return {
      totalSessions: 0,
      nuclearWars: 0,
      chicagoSaved: 0,
      chicagoDestroyed: 0,
    };
  }

  return JSON.parse(data);
}

// Legacy function name for backwards compatibility
export const getGlobalStats = getPostStats;
