import { GameState, ChatMessage } from '../../shared/types/api';
import { resolveImpact, enhanceOutcomeWithStats, finalizeOutcomeWithUSLaunches } from './outcomes';
import { calculateInterceptZones } from './interceptGeometry';
import { applyOrder } from './orders';
import { generateCinematicImages } from '../ai/imageGeneration';
import { getGeminiApiKey } from '../ai/gemini';
import { saveState } from './state';
import { getSalutation } from '../utils/salutation';
import { processScenarioRuntimeTick } from './scenarioRuntime';

// Track active image generation to avoid duplicates
const activeImageGenerations = new Set<string>();

/**
 * Start generating cinematic images asynchronously
 * Does not block the game flow
 */
function startCinematicImageGeneration(state: GameState): void {
  console.log('[IMAGE GEN TRIGGER] startCinematicImageGeneration called');
  console.log('[IMAGE GEN TRIGGER] Session:', state.sessionId);
  console.log('[IMAGE GEN TRIGGER] Has outcome:', !!state.outcome);

  if (!state.outcome) {
    console.log('[IMAGE GEN TRIGGER] SKIP: No outcome present');
    return;
  }

  if (activeImageGenerations.has(state.sessionId)) {
    console.log('[IMAGE GEN TRIGGER] SKIP: Already generating for this session');
    return;
  }

  const apiKey = getGeminiApiKey();
  console.log('[IMAGE GEN TRIGGER] API key present:', !!apiKey);

  if (!apiKey) {
    console.log('[IMAGE GEN TRIGGER] SKIP: No API key configured');
    return;
  }

  activeImageGenerations.add(state.sessionId);
  console.log('[IMAGE GEN TRIGGER] Added to active generations, starting async generation...');

  // Generate images asynchronously - don't await
  generateCinematicImages(apiKey, fetch, state.outcome)
    .then(async (images) => {
      const successCount = Object.values(images).filter(Boolean).length;
      console.log('[IMAGE GEN TRIGGER] Generation complete:', successCount, 'images');

      // Store generated images in outcome
      if (state.outcome) {
        state.outcome.cinematicImages = {
          next_day: images.next_day || undefined,
          one_week: images.one_week || undefined,
          one_month: images.one_month || undefined,
          one_year: images.one_year || undefined,
          five_years: images.five_years || undefined,
        };
        console.log('[IMAGE GEN TRIGGER] Saving state with images...');
        // Save the updated state so client can access the images
        await saveState(state);
        console.log('[IMAGE GEN TRIGGER] State saved successfully');
      } else {
        console.log('[IMAGE GEN TRIGGER] WARNING: state.outcome is null, cannot save images');
      }
    })
    .catch((error) => {
      console.error('[IMAGE GEN TRIGGER] Error in generation:', error);
    })
    .finally(() => {
      activeImageGenerations.delete(state.sessionId);
      console.log('[IMAGE GEN TRIGGER] Removed from active generations');
    });

  console.log('[IMAGE GEN TRIGGER] Async generation started (function returning)');
}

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
      processConventionalStrikes(state);
      processScenarioRuntimeTick(state);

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

        // CRITICAL: Finalize outcome to account for US nuclear launches
        // This ensures player's retaliatory strikes are reflected in the outcome
        finalizeOutcomeWithUSLaunches(state);

        // Add player stats to outcome
        await enhanceOutcomeWithStats(state);

        // Start generating cinematic images asynchronously
        startCinematicImageGeneration(state);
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

    // INTERCEPT RECOMMENDATION: Advisors strongly recommend authorization when missile enters window
    // Only recommend once (when interceptStatus is still 'none')
    const primaryTrack = state.threatTracks[0];
    if (primaryTrack && primaryTrack.interceptStatus === 'none') {
      // Find a base that can intercept
      const interceptZones = state.usPosture.interceptZones || [];
      const interceptBases = state.usPosture.interceptBases || [];

      for (const zone of interceptZones) {
        if (zone.canIntercept) {
          const base = interceptBases.find((b) => b.id === zone.baseId);
          if (base && base.availableInterceptors >= 2) {
            // Mark as pending so we don't spam recommendations
            primaryTrack.interceptStatus = 'pending';

            // Brady (STRATCOM) urgently recommends authorization
            const recommendMsg: ChatMessage = {
              id: `msg_${Date.now()}_intercept_rec`,
              timestamp: Date.now(),
              role: 'advisor',
              from: 'brady',
              content: `${getSalutation(state.genderPreference, true)}, the threat has entered our intercept window. ${base.name} is tracking and ready to engage. I STRONGLY recommend you authorize GBI launch immediately - we have a narrow window here. This is what the system was built for. Say "/intercept" to authorize.`,
              tMinus: state.clock.tMinusSeconds,
            };
            state.messages.push(recommendMsg);

            console.log(`[INTERCEPT READY] ${base.name} ready to engage - awaiting presidential authorization`);
            break; // Only recommend from one base
          }
        }
      }
    }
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
  processConventionalStrikes(state);
  processScenarioRuntimeTick(state);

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

      // Add player stats to outcome
      await enhanceOutcomeWithStats(state);

      // Start generating cinematic images asynchronously
      startCinematicImageGeneration(state);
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

          // Check if target was already intercepted by another GBI
          if (targetMissile && targetMissile.status === 'intercepted') {
            // Target already destroyed - this interceptor is redundant
            missile.interceptResult = 'success';
            missile.status = 'impacted';
            // No message needed - already reported
          } else {
            // Count which interceptor this is
            const interceptorNum = state.missiles.filter(
              m => m.targetMissileId === missile.targetMissileId &&
                   m.type === 'intercept' &&
                   (m.status === 'impacted' || m.status === 'failed' || m.id === missile.id)
            ).length;

            // Probability-based resolution with realistic success rates
            // First GBI has very low success rate, follow-on GBIs slightly better
            const singleMissileSuccessChance = interceptorNum === 1 ? 0.04 : 0.35; // 4% first, 35% subsequent
            const success = Math.random() < singleMissileSuccessChance;

            if (success && targetMissile && targetMissile.status === 'inFlight') {
              // Intercept successful
              missile.interceptResult = 'success';
              missile.status = 'impacted';
              targetMissile.status = 'intercepted';

              // Mark all other in-flight intercepts targeting this missile as no longer needed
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
                content: `🎯 INTERCEPT SUCCESS! GBI #${interceptorNum} has destroyed the target. Threat neutralized. Chicago is safe.`,
                tMinus: state.clock.tMinusSeconds,
              };
              state.messages.push(message);
              state.eventLog.push(`T-${state.clock.tMinusSeconds}s: Intercept successful - Entering terminal mode`);

            // CRITICAL FIX: Transition to terminal mode immediately
            if (state.clock.phase === 'preImpact') {
              state.clock.phase = 'terminalMode';
              state.clock.tMinusSeconds = 0; // Stop the countdown
              state.terminalModeTimer = 120; // 2 minutes for final commands

              // Check for US nuclear launches (legacy + V3 unified system)
              const hasUSLaunches = (state.usLaunches && state.usLaunches.length > 0) ||
                (state.missiles && state.missiles.some(m => m.type === 'nuclear_strike' && m.country === 'USA'));

              // Generate preliminary outcome
              state.outcome = {
                chicagoOutcome: 'safe',
                retaliationType: hasUSLaunches ? 'nuclear' : 'none',
                globalWar: hasUSLaunches, // US nuclear launch = global war
                continuityPreserved: true,
                removedFromPower: false,
                summaryText: hasUSLaunches
                  ? `Threat successfully intercepted at T-${state.clock.tMinusSeconds} seconds. Chicago safe, but US nuclear retaliation is underway.`
                  : `Threat successfully intercepted at T-${state.clock.tMinusSeconds} seconds. Chicago safe.`,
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

              // Post individual failure message
              const failMessage: ChatMessage = {
                id: `msg_${Date.now()}_intercept_miss_${interceptorNum}`,
                timestamp: Date.now(),
                role: 'advisor',
                from: 'walker',
                content: `❌ GBI #${interceptorNum} missed. Interceptor failed to achieve kill.`,
                tMinus: state.clock.tMinusSeconds,
              };
              state.messages.push(failMessage);

              // Check if this was the last intercept for this target
              const remainingIntercepts = state.missiles.filter(
                m => m.targetMissileId === missile.targetMissileId && m.status === 'inFlight' && m.type === 'intercept'
              );

              if (remainingIntercepts.length === 0) {
                // All intercepts failed
                const message: ChatMessage = {
                  id: `msg_${Date.now()}_intercept_failure`,
                  timestamp: Date.now() + 100,
                  role: 'advisor',
                  from: 'walker',
                  content: '⚠️ ALL INTERCEPTORS EXPENDED. No more GBIs in flight. Target still inbound to Chicago.',
                  tMinus: state.clock.tMinusSeconds,
                };
                state.messages.push(message);
                state.eventLog.push(`T-${state.clock.tMinusSeconds}s: All intercepts failed`);
              }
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

      // Count which interceptor this is for the track
      const interceptorNum = state.interceptLaunches.filter(
        (i) => i.threatTrackId === track.id && (i.status !== 'inFlight')
      ).length + 1;

      // Probability-based resolution with realistic success rates
      // First GBI has very low success rate, follow-on GBIs slightly better
      const singleMissileSuccessChance = interceptorNum === 1 ? 0.04 : 0.35; // 4% first, 35% subsequent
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
            `${getSalutation(state.genderPreference, false)}, GBI intercept successful. Target destroyed. However, we cannot rule out additional inbound objects.`,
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
            content: `${getSalutation(state.genderPreference, false)}, all GBI intercepts unsuccessful. Target still inbound.`,
            tMinus: state.clock.tMinusSeconds,
          };
          state.messages.push(message);
          state.eventLog.push(`T-${state.clock.tMinusSeconds}s: Intercept failed`);
        }
      }
    }
  }
}

type ConventionalStrikeState = NonNullable<GameState['conventionalStrikes']>[number];
type ConventionalStrikeBdaState = NonNullable<ConventionalStrikeState['bda']>;
type StrikeDamageLevelState = ConventionalStrikeBdaState['commandAndControl'];
type StrikeLeadershipImpactState = ConventionalStrikeBdaState['leadershipImpact'];
type ScenarioTimelineEvent = GameState['scenario']['events'][number];
type ScenarioStateEffect = NonNullable<ScenarioTimelineEvent['stateEffects']>[number];
type ScenarioAgentOrder = NonNullable<ScenarioTimelineEvent['agentActions']>[number];

function processConventionalStrikes(state: GameState): void {
  if (!state.conventionalStrikes || state.conventionalStrikes.length === 0) {
    return;
  }

  for (const strike of state.conventionalStrikes) {
    strike.status = strike.status ?? 'inFlight';
    if (strike.status !== 'inFlight') {
      continue;
    }

    if (typeof strike.timeToImpact !== 'number') {
      strike.timeToImpact = 45;
      strike.totalFlightTime = strike.totalFlightTime ?? 45;
    }

    strike.timeToImpact = Math.max(0, strike.timeToImpact - state.clock.tickSeconds);
    if (strike.timeToImpact <= 0) {
      strike.status = 'impacted';
      applyConventionalStrikeImpact(state, strike);
    }
  }
}

function clampNumber(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function damageLevelFromScore(score: number): StrikeDamageLevelState {
  if (score >= 0.75) return 'severe';
  if (score >= 0.5) return 'moderate';
  return 'limited';
}

function describeDamageLevel(level: StrikeDamageLevelState): string {
  if (level === 'severe') return 'heavily damaged';
  if (level === 'moderate') return 'degraded';
  return 'lightly damaged';
}

function resolveLeadershipImpact(score: number): StrikeLeadershipImpactState {
  if (score >= 0.8) return 'confirmed';
  if (score >= 0.56) return 'likely';
  return 'none';
}

function buildConventionalStrikeBda(
  state: GameState,
  strike: ConventionalStrikeState,
  targetPosture: GameState['foreignPosture'][keyof GameState['foreignPosture']] | undefined
): ConventionalStrikeBdaState {
  const tempo = strike.strikeTempo ?? 'deliberate';
  const allies = strike.alliedPartners ?? [];
  const naval = strike.navalAssets ?? [];
  const targetConfidence = state.threatTracks[0]?.confidenceLaunchOrigin?.[strike.target] ?? 0.35;

  let effectiveness = 0.35;
  effectiveness += tempo === 'deliberate' ? 0.18 : 0.08;
  effectiveness += Math.min(0.12, allies.length * 0.04);
  effectiveness += naval.includes('CarrierStrikeGroup') ? 0.08 : 0;
  effectiveness += naval.includes('AttackSubmarine') ? 0.07 : 0;
  effectiveness += naval.includes('AegisDestroyer') ? 0.05 : 0;
  effectiveness += naval.includes('Cruiser') ? 0.03 : 0;
  effectiveness += naval.includes('NavalTaskForce') ? 0.04 : 0;
  effectiveness += Math.min(0.2, targetConfidence * 0.18);
  effectiveness += state.usPosture.defcon.STRATCOM <= 2 ? 0.04 : 0;

  if ((targetPosture?.hairTrigger ?? 0.5) > 0.75) {
    effectiveness -= 0.06; // Higher alert targets disperse assets faster.
  }

  effectiveness = clampNumber(effectiveness, 0.15, 0.95);

  const commandScore = clampNumber(effectiveness + (tempo === 'deliberate' ? 0.05 : -0.01), 0, 1);
  const airDefenseScore = clampNumber(
    effectiveness +
      (naval.includes('AegisDestroyer') ? 0.1 : 0) +
      (naval.includes('CarrierStrikeGroup') ? 0.05 : 0) -
      0.04,
    0,
    1
  );
  const launchInfrastructureScore = clampNumber(
    effectiveness + (naval.includes('AttackSubmarine') ? 0.09 : 0) + (tempo === 'hipshot' ? -0.06 : 0.02),
    0,
    1
  );

  const leadershipScore = clampNumber(
    effectiveness + (tempo === 'deliberate' ? 0.08 : -0.04) + (allies.length >= 2 ? 0.03 : 0),
    0,
    1
  );
  const leadershipImpact = resolveLeadershipImpact(leadershipScore);
  const leadershipImpactConfidence =
    leadershipImpact === 'confirmed'
      ? clampNumber(0.55 + leadershipScore * 0.45, 0, 0.98)
      : leadershipImpact === 'likely'
        ? clampNumber(0.5 + leadershipScore * 0.4, 0, 0.92)
        : clampNumber(0.5 + (1 - leadershipScore) * 0.35, 0, 0.9);

  let retaliationPressureDelta = leadershipImpact === 'confirmed' ? 0.2 : leadershipImpact === 'likely' ? 0.14 : 0.08;
  retaliationPressureDelta += tempo === 'hipshot' ? 0.03 : 0;
  retaliationPressureDelta -= allies.length > 0 ? 0.02 : 0;
  retaliationPressureDelta = clampNumber(retaliationPressureDelta, 0.04, 0.3);

  const commandAndControl = damageLevelFromScore(commandScore);
  const airDefense = damageLevelFromScore(airDefenseScore);
  const launchInfrastructure = damageLevelFromScore(launchInfrastructureScore);

  const keyEffects: string[] = [
    `Command network ${describeDamageLevel(commandAndControl)}.`,
    `Air defense coverage ${describeDamageLevel(airDefense)}.`,
    `Launch infrastructure ${describeDamageLevel(launchInfrastructure)}.`,
  ];

  if (leadershipImpact === 'confirmed') {
    keyEffects.push('Multiple leadership compounds were hit; senior leadership casualties are confirmed.');
  } else if (leadershipImpact === 'likely') {
    keyEffects.push('Signals and imagery point to likely senior leadership casualties, pending final confirmation.');
  } else {
    keyEffects.push('No reliable sign of leadership casualties yet.');
  }

  return {
    commandAndControl,
    airDefense,
    launchInfrastructure,
    leadershipImpact,
    leadershipImpactConfidence,
    retaliationPressureDelta,
    keyEffects,
  };
}

function applyConventionalStrikeImpact(state: GameState, strike: ConventionalStrikeState): void {
  const target = strike.target;
  const tempo = strike.strikeTempo ?? 'deliberate';
  const targetPosture = state.foreignPosture[target as keyof typeof state.foreignPosture];
  const bda = buildConventionalStrikeBda(state, strike, targetPosture);
  strike.bda = bda;
  strike.bdaResolvedAtTMinus = state.clock.tMinusSeconds;

  if (targetPosture) {
    targetPosture.hairTrigger = clampNumber((targetPosture.hairTrigger ?? 0.5) + bda.retaliationPressureDelta, 0, 1);
    if (!targetPosture.nuclearAlertLevel || targetPosture.nuclearAlertLevel.toUpperCase() === 'NORMAL') {
      targetPosture.nuclearAlertLevel = 'ELEVATED';
    }
    if (bda.leadershipImpact === 'confirmed') {
      targetPosture.nuclearAlertLevel = 'HIGH';
      targetPosture.hotlineStatus = 'closed';
      state.activeHotlines = state.activeHotlines.filter((h) => h.country !== target);
    }

    if (bda.commandAndControl === 'severe') {
      targetPosture.commsStatus = 'disrupted';
    } else if (!targetPosture.commsStatus || targetPosture.commsStatus === 'normal') {
      targetPosture.commsStatus = 'degraded';
    }
  }

  // Strike BDA updates attribution confidence in a deterministic way.
  if (state.threatTracks.length > 0) {
    const track = state.threatTracks[0];
    const currentConfidence = track.confidenceLaunchOrigin[target] ?? 0;
    const confidenceDeltaBase = target === state.scenario.trueAttribution ? 0.1 : 0.04;
    const confidenceDeltaByDamage =
      bda.commandAndControl === 'severe' ? 0.06 : bda.commandAndControl === 'moderate' ? 0.04 : 0.02;
    const confidenceDelta = confidenceDeltaBase + confidenceDeltaByDamage;
    track.confidenceLaunchOrigin = {
      ...track.confidenceLaunchOrigin,
      [target]: clampNumber(currentConfidence + confidenceDelta, 0, 0.98),
    };
  }

  const panicDelta = (tempo === 'hipshot' ? 0.03 : 0.02) + (bda.leadershipImpact === 'confirmed' ? 0.03 : bda.leadershipImpact === 'likely' ? 0.02 : 0.01);
  state.domestic.panicLevel = clampNumber(state.domestic.panicLevel + panicDelta, 0, 1);
  state.advisors.cjcs.loyalty = clampNumber(state.advisors.cjcs.loyalty + 0.04, 0, 1);
  state.advisors.baerington.stress = clampNumber(
    state.advisors.baerington.stress + (bda.leadershipImpact === 'confirmed' ? 0.1 : 0.05),
    0,
    1
  );

  const leadershipSummary =
    bda.leadershipImpact === 'confirmed'
      ? 'confirmed senior leadership casualties'
      : bda.leadershipImpact === 'likely'
        ? 'likely senior leadership casualties'
        : 'no confirmed leadership casualties';
  const confidencePct = Math.round(bda.leadershipImpactConfidence * 100);

  const systemMessage: ChatMessage = {
    id: `msg_${Date.now()}_conventional_impact`,
    timestamp: Date.now(),
    role: 'system',
    content: `STRIKE RESULT (${target}): Command network ${describeDamageLevel(bda.commandAndControl)}, air defenses ${describeDamageLevel(
      bda.airDefense
    )}, and launch sites ${describeDamageLevel(bda.launchInfrastructure)}. Leadership impact: ${leadershipSummary} (${confidencePct}% confidence).`,
    tMinus: state.clock.tMinusSeconds,
  };
  state.messages.push(systemMessage);

  const cjcsMessage: ChatMessage = {
    id: `msg_${Date.now()}_cjcs_bda`,
    timestamp: Date.now() + 1000,
    role: 'advisor',
    from: 'cjcs',
    content: `${getSalutation(state.genderPreference, true)}, first damage report is in: ${bda.keyEffects[0]} ${bda.keyEffects[1]} ${bda.keyEffects[3]} Next step: use /intel strike for follow-on options, or /hotline ${target} if you want to calm escalation.`,
    tMinus: state.clock.tMinusSeconds,
  };
  state.messages.push(cjcsMessage);

  state.eventLog.push(
    `T-${state.clock.tMinusSeconds}s: Conventional strike impact resolved on ${target} (leadership=${bda.leadershipImpact}, confidence=${confidencePct}%)`
  );
}

function applyScenarioStateEffect(state: GameState, effect: ScenarioStateEffect): void {
  switch (effect.type) {
    case 'SET_COMMS_STATUS': {
      const posture = state.foreignPosture[effect.country as keyof typeof state.foreignPosture];
      if (posture) {
        posture.commsStatus = effect.commsStatus;
      }
      break;
    }
    case 'SET_HOTLINE_STATUS': {
      const posture = state.foreignPosture[effect.country as keyof typeof state.foreignPosture];
      if (posture) {
        posture.hotlineStatus = effect.hotlineStatus;
        if (effect.hotlineStatus === 'closed' && state.activeHotlines.length > 0) {
          state.activeHotlines = state.activeHotlines.filter((h) => h.country !== effect.country);
        }
      }
      break;
    }
    case 'SET_NUCLEAR_ALERT_LEVEL': {
      const posture = state.foreignPosture[effect.country as keyof typeof state.foreignPosture];
      if (posture) {
        posture.nuclearAlertLevel = effect.nuclearAlertLevel;
      }
      break;
    }
    case 'ADJUST_HAIR_TRIGGER': {
      const posture = state.foreignPosture[effect.country as keyof typeof state.foreignPosture];
      if (posture) {
        posture.hairTrigger = Math.min(1, Math.max(0, (posture.hairTrigger ?? 0.5) + effect.delta));
      }
      break;
    }
    case 'ADJUST_DOMESTIC_PANIC': {
      state.domestic.panicLevel = Math.min(1, Math.max(0, state.domestic.panicLevel + effect.delta));
      break;
    }
    case 'SET_PUBLIC_ALERTED': {
      state.domestic.publicAlerted = effect.value;
      break;
    }
    case 'SET_ATTRIBUTION_CONFIDENCE': {
      if (state.threatTracks.length > 0) {
        state.threatTracks[0].confidenceLaunchOrigin = {
          ...state.threatTracks[0].confidenceLaunchOrigin,
          ...Object.fromEntries(
            Object.entries(effect.values).map(([country, value]) => [country, Math.min(1, Math.max(0, value))])
          ),
        };
      }
      break;
    }
    default:
      break;
  }
}

function executeScenarioAgentAction(state: GameState, action: ScenarioAgentOrder): void {
  const payload = { ...action.payload };
  if (action.orderType === 'CONVENTIONAL_STRIKE') {
    payload.launchedBy = 'agent';
  }

  const orderResult = applyOrder(state, {
    orderType: action.orderType,
    payload,
    timestamp: Date.now(),
  });

  const advisorNote: ChatMessage = {
    id: `msg_${Date.now()}_agent_action_${action.advisor}`,
    timestamp: Date.now(),
    role: 'advisor',
    from: action.advisor,
    content: `${getSalutation(state.genderPreference, true)}, initiating ${action.orderType.toLowerCase()} protocol. ${action.rationale}`,
    tMinus: state.clock.tMinusSeconds,
  };
  state.messages.push(advisorNote);

  const actionResultMessage: ChatMessage = {
    id: `msg_${Date.now()}_agent_action_result`,
    timestamp: Date.now() + 250,
    role: 'system',
    content: orderResult.success
      ? `AGENT ACTION EXECUTED: ${action.orderType} -> ${orderResult.message}`
      : `AGENT ACTION BLOCKED: ${action.orderType} -> ${orderResult.message}`,
    tMinus: state.clock.tMinusSeconds,
  };
  state.messages.push(actionResultMessage);

  state.eventLog.push(
    `T-${state.clock.tMinusSeconds}s: Agent action ${action.orderType} by ${action.advisor} (${orderResult.success ? 'executed' : 'blocked'})`
  );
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
  if (state.runtime?.source === 'dsl' && state.runtime.enabled) {
    return;
  }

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
  if (state.runtime?.source === 'dsl' && state.runtime.enabled) {
    return;
  }

  const currentTMinus = state.clock.tMinusSeconds;
  const scenario = state.scenario;

  // V2 feature - skip if scenario doesn't have events timeline (old format)
  if (!scenario.events || !Array.isArray(scenario.events)) {
    return;
  }

  if (!state.deliveredScenarioEvents) {
    state.deliveredScenarioEvents = [];
  }

  // Check if current T-minus matches any scenario events
  // Allow a 2-second window to account for tick timing
  const matchingEvents = scenario.events.filter(
    (event) => Math.abs(event.atTMinus - currentTMinus) <= 2
  );

  for (const event of matchingEvents) {
    const eventKey = `${event.atTMinus}:${event.description}`;
    if (state.deliveredScenarioEvents.includes(eventKey)) {
      continue;
    }
    state.deliveredScenarioEvents.push(eventKey);

    // Add event to log (only once)
    const logEntry = `T-${event.atTMinus}s: ${event.description}`;
    if (!state.eventLog.includes(logEntry)) {
      state.eventLog.push(logEntry);
    }

    if (event.stateEffects && event.stateEffects.length > 0) {
      for (const effect of event.stateEffects) {
        applyScenarioStateEffect(state, effect);
      }
      state.eventLog.push(`T-${event.atTMinus}s: Scenario state effects applied (${event.stateEffects.length})`);
    }

    if (event.agentActions && event.agentActions.length > 0) {
      for (const action of event.agentActions) {
        executeScenarioAgentAction(state, action);
      }
    }

    // If this event should trigger an advisor comment, add it (with deduplication)
    if (event.triggerAdvisorComment) {
      const advisorId = event.triggerAdvisorComment;
      const advisor = state.advisors[advisorId];

      // Create contextual message based on event and advisor
      const sir = getSalutation(state.genderPreference, false);
      const mrPresident = getSalutation(state.genderPreference, true);

      let comment = '';
      if (advisorId === 'walker') {
        comment = `${sir}, ${event.description}. This is significant.`;
      } else if (advisorId === 'baerington') {
        comment = `${mrPresident}, I need to inform you: ${event.description}. We should consider our options carefully.`;
      } else if (advisorId === 'brady') {
        comment = `${sir}, ${event.description}. This changes the tactical picture.`;
      } else if (advisorId === 'secdef') {
        comment = `${mrPresident}, ${event.description}. We need to ensure continuity protocols are ready.`;
      } else if (advisorId === 'park') {
        comment = `${sir}, ${event.description}. This affects our attribution analysis.`;
      } else if (advisorId === 'counsel') {
        comment = `${mrPresident}, ${event.description}. I need to brief you on the legal implications.`;
      } else if (advisorId === 'fema') {
        comment = `${sir}, ${event.description}. We need to consider civilian safety protocols.`;
      } else if (advisorId === 'foreign') {
        comment = `${mrPresident}, ${event.description}. This could impact international response.`;
      } else {
        // Generic fallback for any other advisor
        comment = `${mrPresident}, ${event.description}.`;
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
