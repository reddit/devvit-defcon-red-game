import { GameState, ChatMessage } from '../../shared/types/api';
import { resolveImpact } from './outcomes';
import { calculateInterceptZones } from './interceptGeometry';

/**
 * Advance the game simulation by one tick
 */
export async function advanceTick(state: GameState): Promise<GameState> {
  // Don't tick if game has ended or in cinematic sequence
  if (state.clock.phase === 'ended' || state.clock.phase === 'cinematicSequence') {
    return state;
  }

  const now = Date.now();
  state.clock.lastTickAt = now;

  // Handle terminal mode timer (don't update main clock)
  if (state.clock.phase === 'terminalMode') {
    if (state.terminalModeTimer !== undefined) {
      state.terminalModeTimer = Math.max(0, state.terminalModeTimer - state.clock.tickSeconds);

      // Transition to cinematic sequence when terminal mode expires
      if (state.terminalModeTimer <= 0) {
        state.clock.phase = 'cinematicSequence';
        state.eventLog.push(`Terminal mode ended. Beginning endgame sequence.`);

        const msg: ChatMessage = {
          id: `msg_${Date.now()}_cinematic`,
          timestamp: Date.now(),
          role: 'system',
          content: '🎬 Generating timeline of consequences...',
          tMinus: 0,
        };
        state.messages.push(msg);
      }
    }
    return state; // Don't update game clock during terminal mode
  }

  // Update main game clock (only in preImpact phase)
  if (state.clock.phase === 'preImpact') {
    state.clock.tMinusSeconds = Math.max(0, state.clock.tMinusSeconds - state.clock.tickSeconds);
  }

  // Update threat track ETAs
  for (const track of state.threatTracks) {
    track.etaToImpactSeconds = Math.max(0, track.etaToImpactSeconds - state.clock.tickSeconds);
  }

  // Recalculate intercept zones based on current missile position and phase
  const primaryThreatMissile = state.missiles?.find((m) => m.type === 'threat' && m.status === 'inFlight');
  if (primaryThreatMissile && state.usPosture.interceptBases) {
    state.usPosture.interceptZones = calculateInterceptZones(
      state.usPosture.interceptBases,
      primaryThreatMissile,
      now
    );
  }

  // Update US launch ETAs
  if (state.usLaunches) {
    for (const launch of state.usLaunches) {
      launch.timeToImpact = Math.max(0, launch.timeToImpact - state.clock.tickSeconds);
    }
  }

  // Update intercept launch ETAs
  if (state.interceptLaunches) {
    for (const intercept of state.interceptLaunches) {
      if (intercept.status === 'inFlight') {
        intercept.timeToImpact = Math.max(0, intercept.timeToImpact - state.clock.tickSeconds);
      }
    }
  }

  // V3 - Update unified missile array
  processUnifiedMissiles(state);

  // Natural drift in advisor stress and foreign hairTrigger
  applyNaturalDrift(state);

  // Apply scenario-driven attribution updates (with deduplication)
  applyScenarioAttributionUpdates(state);

  // Trigger scenario events (with deduplication)
  await triggerScenarioEvents(state);

  // Check for intercept resolution
  resolveIntercepts(state);

  // Add event log entry
  state.eventLog.push(`T-${state.clock.tMinusSeconds}s: Tick advanced`);

  // Check if we've reached impact
  if (state.clock.tMinusSeconds <= 0 && state.clock.phase === 'preImpact') {
    await resolveImpact(state);

    // Transition to terminal mode for final commands
    state.clock.phase = 'terminalMode';
    state.terminalModeTimer = 120; // 2 minutes for final commands
    state.eventLog.push(`T-0: Impact occurred. Entering terminal command period.`);

    const terminalMsg: ChatMessage = {
      id: `msg_${Date.now()}_terminal_impact`,
      timestamp: Date.now(),
      role: 'system',
      content: '⏱️ TERMINAL COMMAND PERIOD: 2 minutes remaining. You may issue final orders.',
      tMinus: 0,
    };
    state.messages.push(terminalMsg);
  }

  // Legacy post-impact phase handling (kept for backward compatibility)
  if (state.clock.phase === 'postImpact' && state.postImpactTimer !== undefined) {
    state.postImpactTimer = Math.max(0, state.postImpactTimer - state.clock.tickSeconds);

    // Transition to cinematicSequence instead of ended
    if (state.postImpactTimer <= 0) {
      state.clock.phase = 'cinematicSequence';
      state.eventLog.push(`Post-impact phase ended. Beginning endgame sequence.`);
    }
  }

  return state;
}

/**
 * V3 - Process all missiles in the unified missiles array
 */
function processUnifiedMissiles(state: GameState): void {
  if (!state.missiles || state.missiles.length === 0) {
    return;
  }

  // Update timeToImpact for all in-flight missiles
  for (const missile of state.missiles) {
    if (missile.status === 'inFlight') {
      missile.timeToImpact = Math.max(0, missile.timeToImpact - state.clock.tickSeconds);

      // Check for intercept missile arrival
      if (missile.type === 'intercept' && missile.timeToImpact <= 0) {
        // Find the target missile
        if (missile.targetMissileId) {
          const targetMissile = state.missiles.find(m => m.id === missile.targetMissileId);

          // Simple probability-based resolution
          const singleMissileSuccessChance = 0.40;
          const success = Math.random() < singleMissileSuccessChance;

          if (success && targetMissile && targetMissile.status === 'inFlight') {
            // Intercept successful
            missile.interceptResult = 'success';
            missile.status = 'impacted';
            targetMissile.status = 'intercepted';

            // Mark all other intercepts targeting this missile as successful
            state.missiles
              .filter(m => m.targetMissileId === missile.targetMissileId && m.status === 'inFlight' && m.type === 'intercept')
              .forEach(m => {
                m.interceptResult = 'success';
                m.status = 'impacted';
              });

            const message: ChatMessage = {
              id: `msg_${Date.now()}_intercept_success`,
              timestamp: Date.now(),
              role: 'advisor',
              from: 'walker',
              content: 'Sir, GBI intercept successful. Target destroyed. Threat neutralized. Entering terminal command period.',
              tMinus: state.clock.tMinusSeconds,
            };
            state.messages.push(message);
            state.eventLog.push(`T-${state.clock.tMinusSeconds}s: Intercept successful - Entering terminal mode`);

            // CRITICAL FIX: Transition to terminal mode immediately
            if (state.clock.phase === 'preImpact') {
              state.clock.phase = 'terminalMode';
              state.clock.tMinusSeconds = 0; // Stop the countdown
              state.terminalModeTimer = 120; // 2 minutes for final commands

              // Generate preliminary outcome
              state.outcome = {
                chicagoOutcome: 'safe',
                retaliationType: state.usLaunches && state.usLaunches.length > 0 ? 'nuclear' : 'none',
                globalWar: false,
                continuityPreserved: true,
                removedFromPower: false,
                summaryText: `Threat successfully intercepted at T-${state.clock.tMinusSeconds} seconds. Chicago safe.`,
                threatType: 'real',
                resolutionTime: state.clock.tMinusSeconds,
                resolutionMethod: 'intercept',
                terminalActions: [],
              };

              // Add system message about terminal mode
              const terminalMsg: ChatMessage = {
                id: `msg_${Date.now()}_terminal_mode`,
                timestamp: Date.now(),
                role: 'system',
                content: '⏱️ TERMINAL COMMAND PERIOD: 2 minutes remaining. You may issue final orders before the situation concludes.',
                tMinus: 0,
              };
              state.messages.push(terminalMsg);
            }
          } else {
            // This intercept failed
            missile.interceptResult = 'failure';
            missile.status = 'failed';

            // Check if this was the last intercept for this target
            const remainingIntercepts = state.missiles.filter(
              m => m.targetMissileId === missile.targetMissileId && m.status === 'inFlight' && m.type === 'intercept'
            );

            if (remainingIntercepts.length === 0) {
              // All intercepts failed
              const message: ChatMessage = {
                id: `msg_${Date.now()}_intercept_failure`,
                timestamp: Date.now(),
                role: 'advisor',
                from: 'walker',
                content: 'Sir, all GBI intercepts unsuccessful. Target still inbound.',
                tMinus: state.clock.tMinusSeconds,
              };
              state.messages.push(message);
              state.eventLog.push(`T-${state.clock.tMinusSeconds}s: Intercept failed`);
            }
          }
        }
      }

      // Check for threat/strike missile impact
      if ((missile.type === 'threat' || missile.type === 'nuclear_strike') && missile.timeToImpact <= 0) {
        missile.status = 'impacted';
        // Impact resolution will be handled by resolveImpact() at T-0
      }
    }
  }

  // Sync missile status back to legacy threatTracks for backward compatibility
  if (state.threatTracks.length > 0) {
    const primaryThreat = state.missiles.find(m => m.type === 'threat');
    if (primaryThreat) {
      const track = state.threatTracks[0];
      if (primaryThreat.status === 'intercepted') {
        track.interceptStatus = 'success';
      }
    }
  }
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
  if (!state.interceptLaunches) return;

  // Check each intercept launch
  for (const intercept of state.interceptLaunches) {
    if (intercept.status === 'inFlight' && intercept.timeToImpact <= 0) {
      // Find the associated threat track
      const track = state.threatTracks.find((t) => t.id === intercept.threatTrackId);

      if (!track || track.interceptStatus !== 'launched') {
        // Track already resolved or not found
        intercept.status = 'failure';
        continue;
      }

      // Simple probability-based resolution
      // Each GBI has ~40% success rate, 2 missiles means higher overall chance
      const singleMissileSuccessChance = 0.40;
      const success = Math.random() < singleMissileSuccessChance;

      if (success) {
        intercept.status = 'success';

        // Mark ALL intercepts for this track as resolved
        state.interceptLaunches
          .filter((i) => i.threatTrackId === track.id && i.status === 'inFlight')
          .forEach((i) => {
            i.status = 'success';
          });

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

        // Exit after first successful intercept
        break;
      } else {
        intercept.status = 'failure';

        // Check if this was the last intercept for this track
        const remainingIntercepts = state.interceptLaunches.filter(
          (i) => i.threatTrackId === track.id && i.status === 'inFlight'
        );

        if (remainingIntercepts.length === 0) {
          // All intercepts failed
          track.interceptStatus = 'failure';
          const message: ChatMessage = {
            id: `msg_${Date.now()}_intercept_failure`,
            timestamp: Date.now(),
            role: 'advisor',
            from: 'walker',
            content: 'Sir, all GBI intercepts unsuccessful. Target still inbound.',
            tMinus: state.clock.tMinusSeconds,
          };
          state.messages.push(message);
          state.eventLog.push(`T-${state.clock.tMinusSeconds}s: Intercept failed`);
        }
      }
    }
  }
}

/**
 * Check if a similar message was recently added (deduplication)
 */
function isDuplicateMessage(state: GameState, content: string, withinSeconds: number = 5): boolean {
  const now = Date.now();
  const cutoff = now - withinSeconds * 1000;

  return state.messages.some(
    (msg) =>
      msg.timestamp > cutoff &&
      msg.content === content
  );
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

  // Initialize delivered updates tracking if not present
  if (!state.deliveredAttributionUpdates) {
    state.deliveredAttributionUpdates = [];
  }

  // Check if current T-minus matches any attribution timeline entry
  // Allow a 2-second window to account for tick timing
  const matchingEntry = scenario.attributionTimeline.find(
    (entry) => Math.abs(entry.atTMinus - currentTMinus) <= 2 &&
              !state.deliveredAttributionUpdates?.includes(entry.atTMinus)
  );

  if (matchingEntry && state.threatTracks.length > 0) {
    // Mark this update as delivered
    state.deliveredAttributionUpdates!.push(matchingEntry.atTMinus);

    // Apply confidence updates to primary threat track
    const track = state.threatTracks[0];
    track.confidenceLaunchOrigin = { ...matchingEntry.confidenceUpdates };

    // Assign intelligence updates to the most relevant advisor
    if (matchingEntry.intelBrief) {
      const advisorId = determineRelevantAdvisor(matchingEntry.intelBrief);
      const message: ChatMessage = {
        id: `msg_${Date.now()}_intel_update`,
        timestamp: Date.now(),
        role: 'advisor',
        from: advisorId,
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
 * Determine which advisor should deliver an intelligence update based on content
 */
function determineRelevantAdvisor(intelBrief: string): 'walker' | 'baerington' | 'brady' | 'secdef' | 'park' | 'counsel' | 'fema' | 'foreign' {
  const content = intelBrief.toLowerCase();

  // Cyber/attribution intelligence -> Park (Cyber Intelligence)
  if (
    content.includes('cyber') ||
    content.includes('sigint') ||
    content.includes('attribution') ||
    content.includes('digital') ||
    content.includes('hack') ||
    content.includes('forensic') ||
    content.includes('evidence')
  ) {
    return 'park';
  }

  // Legal/constitutional intelligence -> Counsel
  if (
    content.includes('legal') ||
    content.includes('constitutional') ||
    content.includes('law') ||
    content.includes('authority') ||
    content.includes('war powers')
  ) {
    return 'counsel';
  }

  // Civilian/domestic intelligence -> FEMA
  if (
    content.includes('civilian') ||
    content.includes('evacuation') ||
    content.includes('casualt') ||
    content.includes('chicago') ||
    content.includes('population') ||
    content.includes('emergency')
  ) {
    return 'fema';
  }

  // Continuity of government -> SecDef
  if (
    content.includes('continuity') ||
    content.includes('succession') ||
    content.includes('cabinet') ||
    content.includes('government')
  ) {
    return 'secdef';
  }

  // Military/technical intelligence -> Walker (Military Intelligence)
  if (
    content.includes('radar') ||
    content.includes('satellite') ||
    content.includes('trajectory') ||
    content.includes('tracking') ||
    content.includes('missile') ||
    content.includes('warhead') ||
    content.includes('intercept') ||
    content.includes('defense')
  ) {
    return 'walker';
  }

  // Diplomatic/strategic intelligence -> Baerington (State Department)
  if (
    content.includes('diplomatic') ||
    content.includes('moscow') ||
    content.includes('beijing') ||
    content.includes('embassy') ||
    content.includes('foreign') ||
    content.includes('russia') ||
    content.includes('china') ||
    content.includes('hotline') ||
    content.includes('communication')
  ) {
    return 'baerington';
  }

  // General/theater intelligence -> Brady (STRATCOM)
  if (
    content.includes('stratcom') ||
    content.includes('nuclear') ||
    content.includes('forces') ||
    content.includes('alert') ||
    content.includes('readiness')
  ) {
    return 'brady';
  }

  // Default to Walker for military intelligence
  return 'walker';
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
    // Add event to log (only once)
    const logEntry = `T-${currentTMinus}s: ${event.description}`;
    if (!state.eventLog.includes(logEntry)) {
      state.eventLog.push(logEntry);
    }

    // If this event should trigger an advisor comment, add it (with deduplication)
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
      } else if (advisorId === 'secdef') {
        comment = `Mr. President, ${event.description}. We need to ensure continuity protocols are ready.`;
      } else if (advisorId === 'park') {
        comment = `Sir, ${event.description}. This affects our attribution analysis.`;
      } else if (advisorId === 'counsel') {
        comment = `Mr. President, ${event.description}. I need to brief you on the legal implications.`;
      } else if (advisorId === 'fema') {
        comment = `Sir, ${event.description}. We need to consider civilian safety protocols.`;
      } else if (advisorId === 'foreign') {
        comment = `Mr. President, ${event.description}. This could impact international response.`;
      } else {
        // Generic fallback for any other advisor
        comment = `Mr. President, ${event.description}.`;
      }

      // Check for duplicate before adding
      if (!isDuplicateMessage(state, comment)) {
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
