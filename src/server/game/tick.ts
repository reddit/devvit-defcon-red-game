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

  // Check for intercept resolution
  resolveIntercepts(state);

  // Add event log entry
  state.eventLog.push(`T-${state.clock.tMinusSeconds}s: Tick advanced`);

  // Check if we've reached impact
  if (state.clock.tMinusSeconds <= 0 && state.clock.phase === 'preImpact') {
    state.clock.phase = 'postImpact';
    await resolveImpact(state);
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
 * Check if the game should auto-tick based on real time
 */
export function shouldAutoTick(state: GameState): boolean {
  if (state.clock.phase !== 'preImpact') {
    return false;
  }

  if (!state.clock.lastTickAt) {
    return true;
  }

  const elapsed = Date.now() - state.clock.lastTickAt;
  return elapsed >= state.clock.realTimePerTickMs;
}
