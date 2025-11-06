import { GameState, ChatMessage } from '../../shared/types/api';
import { resolveImpact } from './outcomes';

/**
 * Advance the game simulation by one tick
 */
export async function advanceTick(state: GameState): Promise<GameState> {
  // Don't tick if game has ended
  if (state.clock.phase === 'ended') {
    return state;
  }

  // Update clock
  const now = Date.now();
  state.clock.tMinusSeconds = Math.max(0, state.clock.tMinusSeconds - state.clock.tickSeconds);
  state.clock.lastTickAt = now;

  // Update threat track ETAs
  for (const track of state.threatTracks) {
    track.etaToImpactSeconds = Math.max(0, track.etaToImpactSeconds - state.clock.tickSeconds);
  }

  // Natural drift in advisor stress and foreign hairTrigger
  applyNaturalDrift(state);

  // Apply scenario-driven attribution updates
  applyScenarioAttributionUpdates(state);

  // Trigger scenario events
  await triggerScenarioEvents(state);

  // Check for intercept resolution
  resolveIntercepts(state);

  // Add event log entry
  state.eventLog.push(`T-${state.clock.tMinusSeconds}s: Tick advanced`);

  // Check if we've reached impact
  if (state.clock.tMinusSeconds <= 0 && state.clock.phase === 'preImpact') {
    state.clock.phase = 'postImpact';
    state.postImpactTimer = 120; // 2 minutes to respond post-impact
    await resolveImpact(state);
  }

  // Handle post-impact phase countdown
  if (state.clock.phase === 'postImpact' && state.postImpactTimer !== undefined) {
    state.postImpactTimer = Math.max(0, state.postImpactTimer - state.clock.tickSeconds);

    // End game when post-impact timer expires
    if (state.postImpactTimer <= 0) {
      state.clock.phase = 'ended';
      state.eventLog.push(`Post-impact phase ended. Game concluded.`);
    }
  }

  return state;
}

/**
 * Apply natural drift to stress, panic, and hairTrigger values
 */
function applyNaturalDrift(state: GameState): void {
  // Advisors get slightly more stressed over time
  for (const advisorId in state.advisors) {
    const advisor = state.advisors[advisorId as keyof typeof state.advisors];
    advisor.stress = Math.min(1.0, advisor.stress + 0.005);
  }

  // Foreign powers get slightly more twitchy as time passes without communication
  if (state.foreignPosture.Russia.hotlineStatus === 'available') {
    state.foreignPosture.Russia.hairTrigger = Math.min(
      1.0,
      state.foreignPosture.Russia.hairTrigger + 0.01
    );
  }

  if (state.foreignPosture.China.hotlineStatus === 'available') {
    state.foreignPosture.China.hairTrigger = Math.min(
      1.0,
      state.foreignPosture.China.hairTrigger + 0.008
    );
  }

  // Domestic panic slowly increases
  state.domestic.panicLevel = Math.min(1.0, state.domestic.panicLevel + 0.002);
}

/**
 * Resolve any pending intercept attempts
 */
function resolveIntercepts(state: GameState): void {
  for (const track of state.threatTracks) {
    if (track.interceptStatus === 'launched') {
      // Simple probability-based resolution
      const successChance = 0.45;
      const success = Math.random() < successChance;

      if (success) {
        track.interceptStatus = 'success';
        const message: ChatMessage = {
          id: `msg_${Date.now()}_intercept_success`,
          timestamp: Date.now(),
          role: 'advisor',
          from: 'walker',
          content:
            'Sir, GBI intercept successful. Target destroyed. However, we cannot rule out additional inbound objects.',
          tMinus: state.clock.tMinusSeconds,
        };
        state.messages.push(message);
        state.eventLog.push(`T-${state.clock.tMinusSeconds}s: Intercept successful`);
      } else {
        track.interceptStatus = 'failure';
        const message: ChatMessage = {
          id: `msg_${Date.now()}_intercept_failure`,
          timestamp: Date.now(),
          role: 'advisor',
          from: 'walker',
          content: 'Sir, GBI intercept unsuccessful. Target still inbound.',
          tMinus: state.clock.tMinusSeconds,
        };
        state.messages.push(message);
        state.eventLog.push(`T-${state.clock.tMinusSeconds}s: Intercept failed`);
      }
    }
  }
}

/**
 * Apply scenario-driven attribution confidence updates based on timeline
 */
function applyScenarioAttributionUpdates(state: GameState): void {
  const currentTMinus = state.clock.tMinusSeconds;
  const scenario = state.scenario;

  // V2 feature - skip if scenario doesn't have attribution timeline (old format)
  if (!scenario.attributionTimeline || !Array.isArray(scenario.attributionTimeline)) {
    return;
  }

  // Check if current T-minus matches any attribution timeline entry
  // Allow a 2-second window to account for tick timing
  const matchingEntry = scenario.attributionTimeline.find(
    (entry) => Math.abs(entry.atTMinus - currentTMinus) <= 2
  );

  if (matchingEntry && state.threatTracks.length > 0) {
    // Apply confidence updates to primary threat track
    const track = state.threatTracks[0];
    track.confidenceLaunchOrigin = { ...matchingEntry.confidenceUpdates };

    // If there's an intel brief, add it as a message from Walker
    if (matchingEntry.intelBrief) {
      const message: ChatMessage = {
        id: `msg_${Date.now()}_intel_update`,
        timestamp: Date.now(),
        role: 'advisor',
        from: 'walker',
        content: matchingEntry.intelBrief,
        tMinus: currentTMinus,
      };
      state.messages.push(message);
    }

    state.eventLog.push(
      `T-${currentTMinus}s: Attribution confidence updated based on new intelligence`
    );
  }
}

/**
 * Trigger scenario-specific events based on timeline
 */
async function triggerScenarioEvents(state: GameState): Promise<void> {
  const currentTMinus = state.clock.tMinusSeconds;
  const scenario = state.scenario;

  // V2 feature - skip if scenario doesn't have events timeline (old format)
  if (!scenario.events || !Array.isArray(scenario.events)) {
    return;
  }

  // Check if current T-minus matches any scenario events
  // Allow a 2-second window to account for tick timing
  const matchingEvents = scenario.events.filter(
    (event) => Math.abs(event.atTMinus - currentTMinus) <= 2
  );

  for (const event of matchingEvents) {
    // Add event to log
    state.eventLog.push(`T-${currentTMinus}s: ${event.description}`);

    // If this event should trigger an advisor comment, add it
    if (event.triggerAdvisorComment) {
      const advisorId = event.triggerAdvisorComment;
      const advisor = state.advisors[advisorId];

      // Create contextual message based on event and advisor
      let comment = '';
      if (advisorId === 'walker') {
        comment = `Sir, ${event.description}. This is significant.`;
      } else if (advisorId === 'baerington') {
        comment = `Mr. President, I need to inform you: ${event.description}. We should consider our options carefully.`;
      } else if (advisorId === 'brady') {
        comment = `Sir, ${event.description}. This changes the tactical picture.`;
      }

      const message: ChatMessage = {
        id: `msg_${Date.now()}_event_${advisorId}`,
        timestamp: Date.now(),
        role: 'advisor',
        from: advisorId,
        content: comment,
        tMinus: currentTMinus,
      };
      state.messages.push(message);

      // Update last proactive briefing time for this advisor (V2 feature)
      if (state.lastProactiveBriefing) {
        state.lastProactiveBriefing[advisorId] = currentTMinus;
      }
    }
  }
}

/**
 * Check if the game should auto-tick based on real time
 */
export function shouldAutoTick(state: GameState): boolean {
  // Allow auto-tick in both preImpact and postImpact phases
  if (state.clock.phase === 'ended') {
    return false;
  }

  if (!state.clock.lastTickAt) {
    return true;
  }

  const elapsed = Date.now() - state.clock.lastTickAt;
  return elapsed >= state.clock.realTimePerTickMs;
}
