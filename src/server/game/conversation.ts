import { GameState, TopicMention, UserInstruction, AdvisorId } from '../../shared/types/game';

/**
 * Topic tracking utilities for reducing redundant advisor responses
 */

/**
 * Normalize a topic string for consistent tracking
 * Examples: "time remaining" -> "time_remaining", "DEFCON level" -> "defcon_level"
 */
export function normalizeTopic(topic: string): string {
  return topic.toLowerCase().replace(/\s+/g, '_').replace(/[^a-z0-9_]/g, '');
}

/**
 * Extract topics from a message
 * Returns normalized topic strings based on common patterns
 */
export function extractTopics(message: string): string[] {
  const topics: string[] = [];
  const lowerMessage = message.toLowerCase();

  // Time-related topics
  if (
    lowerMessage.includes('time') ||
    lowerMessage.includes('minutes') ||
    lowerMessage.includes('t-') ||
    lowerMessage.includes('eta')
  ) {
    topics.push('time_remaining');
  }

  // DEFCON level
  if (lowerMessage.includes('defcon')) {
    topics.push('defcon_level');
  }

  // Attribution topics
  if (lowerMessage.includes('russia') || lowerMessage.includes('russian')) {
    topics.push('attribution_russia');
  }
  if (lowerMessage.includes('china') || lowerMessage.includes('chinese')) {
    topics.push('attribution_china');
  }
  if (lowerMessage.includes('dprk') || lowerMessage.includes('north korea')) {
    topics.push('attribution_dprk');
  }

  // Intercept/defense
  if (
    lowerMessage.includes('intercept') ||
    lowerMessage.includes('gbi') ||
    lowerMessage.includes('thaad') ||
    lowerMessage.includes('missile defense')
  ) {
    topics.push('intercept_options');
  }

  // Retaliation
  if (
    lowerMessage.includes('retaliat') ||
    lowerMessage.includes('strike back') ||
    lowerMessage.includes('launch') ||
    lowerMessage.includes('nuclear response')
  ) {
    topics.push('retaliation');
  }

  // Evacuation/civilian protection
  if (
    lowerMessage.includes('evacuat') ||
    lowerMessage.includes('civilian') ||
    lowerMessage.includes('chicago') ||
    lowerMessage.includes('warning') ||
    lowerMessage.includes('alert public')
  ) {
    topics.push('civilian_protection');
  }

  // Hotline/diplomatic
  if (
    lowerMessage.includes('hotline') ||
    lowerMessage.includes('diplomatic') ||
    lowerMessage.includes('contact') ||
    lowerMessage.includes('communication')
  ) {
    topics.push('diplomacy');
  }

  // Allied coordination
  if (/\b(allies|coalition|nato|uk|france)\b/.test(lowerMessage)) {
    topics.push('ally_coordination');
  }

  // Naval posture
  if (
    lowerMessage.includes('naval') ||
    lowerMessage.includes('fleet') ||
    lowerMessage.includes('carrier') ||
    lowerMessage.includes('destroyer') ||
    lowerMessage.includes('submarine')
  ) {
    topics.push('naval_posture');
  }

  // Strike planning depth
  if (
    lowerMessage.includes('hipshot') ||
    lowerMessage.includes('deliberate') ||
    lowerMessage.includes('package') ||
    lowerMessage.includes('course of action') ||
    lowerMessage.includes('coa')
  ) {
    topics.push('strike_planning');
  }

  // Contingency planning
  if (
    lowerMessage.includes('contingenc') ||
    lowerMessage.includes('fallback') ||
    lowerMessage.includes('if this fails')
  ) {
    topics.push('contingencies');
  }

  // Continuity of government
  if (
    lowerMessage.includes('continuity') ||
    lowerMessage.includes('cog') ||
    lowerMessage.includes('bunker') ||
    lowerMessage.includes('relocate')
  ) {
    topics.push('continuity_of_government');
  }

  return topics;
}

/**
 * Check if a topic was mentioned recently (within timeframe seconds)
 */
export function wasTopicRecentlyMentioned(
  state: GameState,
  topic: string,
  timeframeSeconds: number = 180
): boolean {
  if (!state.conversationContext) return false;

  const mention = state.conversationContext.topicsDiscussed[topic];
  if (!mention) return false;

  // Check if topic is still within the timeframe
  const timeSinceMention = mention.lastMentionedAt - state.clock.tMinusSeconds;
  return timeSinceMention <= timeframeSeconds;
}

/**
 * Check if a topic is suppressed by user instruction
 */
export function isTopicSuppressed(state: GameState, topic: string): boolean {
  if (!state.conversationContext) return false;

  const mention = state.conversationContext.topicsDiscussed[topic];
  if (!mention || !mention.suppressedUntil) return false;

  // Check if suppression is still active
  return state.clock.tMinusSeconds >= mention.suppressedUntil;
}

/**
 * Track that a topic was mentioned
 */
export function trackTopicMention(
  state: GameState,
  topic: string,
  mentionedBy: AdvisorId | 'player' | 'system'
): void {
  if (!state.conversationContext) {
    state.conversationContext = {
      topicsDiscussed: {},
      userInstructions: [],
    };
  }

  state.conversationContext.topicsDiscussed[topic] = {
    topic,
    lastMentionedAt: state.clock.tMinusSeconds,
    mentionedBy,
  };
}

/**
 * Add a user instruction to suppress a topic
 */
export function addUserInstruction(
  state: GameState,
  instruction: string,
  topic: string,
  durationSeconds: number = 300 // Default 5 minutes
): void {
  if (!state.conversationContext) {
    state.conversationContext = {
      topicsDiscussed: {},
      userInstructions: [],
    };
  }

  const userInstruction: UserInstruction = {
    instruction,
    topic,
    appliedAt: state.clock.tMinusSeconds,
    expiresAt: state.clock.tMinusSeconds - durationSeconds,
  };

  state.conversationContext.userInstructions.push(userInstruction);

  // Also mark the topic as suppressed
  const existingMention = state.conversationContext.topicsDiscussed[topic];
  state.conversationContext.topicsDiscussed[topic] = {
    topic,
    lastMentionedAt: existingMention?.lastMentionedAt || state.clock.tMinusSeconds,
    mentionedBy: existingMention?.mentionedBy || 'system',
    suppressedUntil: state.clock.tMinusSeconds - durationSeconds,
  };
}

/**
 * Clean up expired user instructions
 */
export function cleanupExpiredInstructions(state: GameState): void {
  if (!state.conversationContext) return;

  const currentTMinus = state.clock.tMinusSeconds;

  // Remove expired instructions
  state.conversationContext.userInstructions = state.conversationContext.userInstructions.filter(
    (instruction) => currentTMinus >= instruction.expiresAt
  );

  // Remove expired suppressions from topic mentions
  for (const topic in state.conversationContext.topicsDiscussed) {
    const mention = state.conversationContext.topicsDiscussed[topic];
    if (mention.suppressedUntil && currentTMinus < mention.suppressedUntil) {
      delete mention.suppressedUntil;
    }
  }
}

/**
 * Should an advisor speak based on cooldown?
 * Returns true if enough time has passed since their last proactive briefing
 */
export function canAdvisorSpeak(
  state: GameState,
  advisorId: AdvisorId,
  cooldownSeconds: number = 90
): boolean {
  const lastSpoke = state.lastProactiveBriefing[advisorId];
  if (lastSpoke === Infinity) return true; // Never spoken, can speak

  const timeSinceLastSpoke = lastSpoke - state.clock.tMinusSeconds;
  return timeSinceLastSpoke >= cooldownSeconds;
}

/**
 * Mark that an advisor spoke
 */
export function markAdvisorSpoke(state: GameState, advisorId: AdvisorId): void {
  state.lastProactiveBriefing[advisorId] = state.clock.tMinusSeconds;
}

/**
 * Get redundancy check summary for prompt
 * Returns a string to include in AI prompts about what to avoid
 */
export function getRedundancyGuidance(state: GameState): string {
  if (!state.conversationContext) return '';

  const recentTopics: string[] = [];
  const suppressedTopics: string[] = [];

  for (const topic in state.conversationContext.topicsDiscussed) {
    const mention = state.conversationContext.topicsDiscussed[topic];

    // Check if recently mentioned (last 3 minutes)
    if (wasTopicRecentlyMentioned(state, topic, 180)) {
      const timeAgo = Math.floor((mention.lastMentionedAt - state.clock.tMinusSeconds) / 60);
      recentTopics.push(`${topic.replace(/_/g, ' ')} (${timeAgo}m ago)`);
    }

    // Check if suppressed
    if (isTopicSuppressed(state, topic)) {
      suppressedTopics.push(topic.replace(/_/g, ' '));
    }
  }

  let guidance = '';

  if (recentTopics.length > 0) {
    guidance += `\nRecently discussed (avoid repeating): ${recentTopics.join(', ')}`;
  }

  if (suppressedTopics.length > 0) {
    guidance += `\nUser requested NOT to mention: ${suppressedTopics.join(', ')}`;
  }

  if (state.conversationContext.userInstructions.length > 0) {
    const activeInstructions = state.conversationContext.userInstructions
      .filter((i) => state.clock.tMinusSeconds >= i.expiresAt)
      .map((i) => i.instruction);

    if (activeInstructions.length > 0) {
      guidance += `\nUser instructions: ${activeInstructions.join('; ')}`;
    }
  }

  return guidance;
}
