import { GameState, Order, ChatMessage, HotlineDialogue, GenderPreference } from '../../shared/types/api';
import { Missile, MissileType, MissileCountry, MissileStatus, InterceptBase } from '../../shared/types/game';
import {
  selectBestInterceptBase,
  calculateInterceptRendezvous,
} from './interceptGeometry';
import { getGenderDisplayName, getSalutation } from '../utils/salutation';
import { tryExecuteRuntimeOrder } from './scenarioRuntime';

/**
 * Launch interceptors from a base (reusable helper for manual and auto-launch)
 * Returns the number of interceptors launched
 */
export function launchInterceptors(
  state: GameState,
  selectedBase: InterceptBase,
  threatMissile: Missile,
  count: number,
  isAutoLaunch: boolean = false
): number {
  const primaryTrack = state.threatTracks[0];
  if (!primaryTrack) return 0;

  // Mark track status
  primaryTrack.interceptStatus = 'launched';

  // Initialize arrays if needed
  if (!state.interceptLaunches) state.interceptLaunches = [];
  if (!state.missiles) state.missiles = [];

  // Calculate intercept rendezvous - where GBI and threat will meet
  const rendezvous = calculateInterceptRendezvous(selectedBase.location, threatMissile, Date.now());
  if (!rendezvous) {
    console.error('Failed to calculate intercept rendezvous');
    return 0;
  }
  const { interceptPoint, timeToIntercept } = rendezvous;

  // Launch interceptors
  for (let i = 0; i < count; i++) {
    const interceptId = `intercept_${Date.now()}_${i}`;

    // Legacy format (for backward compatibility)
    state.interceptLaunches.push({
      id: interceptId,
      launchedAt: Date.now(),
      launchedAtTMinus: state.clock.tMinusSeconds,
      timeToImpact: timeToIntercept,
      status: 'inFlight',
      threatTrackId: primaryTrack.id || primaryTrack.trackId,
    });

    // V3 unified format
    const interceptMissile: Missile = {
      id: interceptId,
      type: 'intercept' as MissileType,
      country: 'USA' as MissileCountry,
      launchedAt: Date.now(),
      launchedAtTMinus: state.clock.tMinusSeconds,

      origin: selectedBase.location,
      target: interceptPoint, // This is now the calculated rendezvous point

      timeToImpact: timeToIntercept,
      totalFlightTime: timeToIntercept,

      status: 'inFlight' as MissileStatus,
      warheadAssessment: 'conventional',

      targetMissileId: threatMissile.id,
      description: `GBI interceptor #${i + 1} from ${selectedBase.name}`,
    };
    state.missiles.push(interceptMissile);
  }

  // Deduct interceptors from base inventory
  selectedBase.availableInterceptors -= count;

  // Log the action
  const launchSource = isAutoLaunch ? 'AUTO-LAUNCH' : 'Launch authorized';
  const message: ChatMessage = {
    id: `msg_${Date.now()}_intercept`,
    timestamp: Date.now(),
    role: 'system',
    from: 'walker',
    content: `🚀 GBI ${launchSource} - ${selectedBase.name} engaging threat. ${count} interceptor${count > 1 ? 's' : ''} away. Time to intercept: ${timeToIntercept} seconds.`,
    tMinus: state.clock.tMinusSeconds,
  };
  state.messages.push(message);
  state.eventLog.push(
    `T-${state.clock.tMinusSeconds}s: ${count} GBI interceptors ${isAutoLaunch ? 'auto-' : ''}launched from ${selectedBase.name}`
  );

  // Effects: reduces panic slightly, shows action
  state.domestic.panicLevel = Math.max(0, state.domestic.panicLevel - 0.05);

  return count;
}

/**
 * Apply a player order to the game state
 */
export function applyOrder(state: GameState, order: Order): { success: boolean; message: string } {
  try {
    const runtimeAttempt = tryExecuteRuntimeOrder(state, order);
    if (runtimeAttempt.handled) {
      return {
        success: runtimeAttempt.success,
        message: runtimeAttempt.message,
      };
    }
  } catch (runtimeError) {
    console.error('Error in runtime order execution path:', runtimeError);
  }

  return applyLegacyOrder(state, order);
}

export function applyLegacyOrder(state: GameState, order: Order): { success: boolean; message: string } {
  try {
    switch (order.orderType) {
      case 'SET_DEFCON':
        return setDefcon(state, order);
      case 'AUTHORIZE_INTERCEPT':
        return authorizeIntercept(state, order);
      case 'WARN_PUBLIC':
        return warnPublic(state, order);
      case 'OPEN_HOTLINE':
        return openHotline(state, order);
      case 'LAUNCH_RETALIATION':
        return launchRetaliation(state, order);
      case 'ABORT_LAUNCH':
        return abortLaunch(state, order);
      case 'EVACUATE_CITY':
        return evacuateCity(state, order);
      case 'CONVENTIONAL_STRIKE':
        return conventionalStrike(state, order);
      case 'DEPLOY_THAAD':
        return deployThaad(state, order);
      case 'AUTHORIZE_CONTINUITY':
        return authorizeContinuity(state, order);
      case 'RECALL_BOMBERS':
        return recallBombers(state, order);
      case 'CANCEL_ORDER':
        return cancelOrder(state, order);
      case 'CONSULT_CABINET':
        return consultCabinet(state, order);
      case 'REQUEST_INTEL':
        return requestIntel(state, order);
      case 'VIEW_SETTINGS':
        return viewSettings(state, order);
      case 'SET_GENDER':
        return setGender(state, order);
      case 'EXECUTE_SCENARIO_ACTION':
        return {
          success: false,
          message:
            'Scenario action runtime is not enabled for this scenario. Use built-in commands instead.',
        };
      default:
        return { success: false, message: `Unknown order type: ${order.orderType}` };
    }
  } catch (error) {
    console.error('Error applying order:', error);
    return { success: false, message: 'Failed to apply order' };
  }
}

/**
 * SET_DEFCON: Change DEFCON level
 */
function setDefcon(state: GameState, order: Order): { success: boolean; message: string } {
  const { command, level } = order.payload as { command: string; level: number };

  if (!command || !['STRATCOM', 'NORTHCOM'].includes(command)) {
    return { success: false, message: 'Invalid command specified' };
  }

  if (level < 1 || level > 5) {
    return { success: false, message: 'DEFCON level must be 1-5' };
  }

  const oldLevel = state.usPosture.defcon[command as 'STRATCOM' | 'NORTHCOM'];
  state.usPosture.defcon[command as 'STRATCOM' | 'NORTHCOM'] = level;

  // Effects
  if (level === 1) {
    // DEFCON 1 raises foreign hairTrigger
    state.foreignPosture.Russia.hairTrigger = Math.min(
      1.0,
      (state.foreignPosture.Russia.hairTrigger ?? 0.3) + 0.15
    );
    state.foreignPosture.China.hairTrigger = Math.min(
      1.0,
      (state.foreignPosture.China.hairTrigger ?? 0.25) + 0.12
    );

    // Brady likes this
    state.advisors.brady.loyalty = Math.min(1.0, state.advisors.brady.loyalty + 0.05);

    // Baerington gets stressed
    state.advisors.baerington.stress = Math.min(1.0, state.advisors.baerington.stress + 0.1);
  }

  // Log the action
  const message: ChatMessage = {
    id: `msg_${Date.now()}_defcon`,
    timestamp: Date.now(),
    role: 'system',
    content: `${command} DEFCON level changed from ${oldLevel} to ${level}.`,
    tMinus: state.clock.tMinusSeconds,
  };
  state.messages.push(message);
  state.eventLog.push(`T-${state.clock.tMinusSeconds}s: ${command} DEFCON ${oldLevel} → ${level}`);

  return { success: true, message: `${command} DEFCON set to ${level}` };
}

/**
 * AUTHORIZE_INTERCEPT: Launch missile interceptor(s)
 * Now supports 1-5 interceptors with realistic zone-based validation
 */
function authorizeIntercept(state: GameState, order: Order): { success: boolean; message: string } {
  const primaryTrack = state.threatTracks[0];

  if (!primaryTrack) {
    return { success: false, message: 'No threat track to intercept' };
  }

  // Allow multiple intercept launches - don't block if already launched
  // (The president may decide to send more interceptors)

  // Get primary threat missile
  const primaryThreatMissile = state.missiles?.find((m) => m.type === 'threat' && m.status === 'inFlight');
  if (!primaryThreatMissile) {
    return { success: false, message: 'No active threat missile detected' };
  }

  // Parse order parameters
  const { interceptorCount, baseId } = order.payload as {
    interceptorCount?: number;
    baseId?: string;
  };
  const requestedCount = interceptorCount || 2; // Default to 2 (standard GBI doctrine)

  // Validate interceptor count
  if (requestedCount < 1 || requestedCount > 5) {
    return { success: false, message: 'Interceptor count must be between 1 and 5' };
  }

  // Validate intercept zones and select base
  const interceptBases = state.usPosture.interceptBases || [];
  const interceptZones = state.usPosture.interceptZones || [];

  // Select base (either specified or auto-select best)
  let selectedBase;
  if (baseId) {
    selectedBase = interceptBases.find((b) => b.id === baseId);
    if (!selectedBase) {
      return { success: false, message: `Base ${baseId} not found` };
    }
  } else {
    selectedBase = selectBestInterceptBase(
      interceptBases,
      interceptZones,
      primaryThreatMissile,
      Date.now()
    );
  }

  if (!selectedBase) {
    return {
      success: false,
      message:
        'No intercept base is in position. Threat has passed intercept zones or is not in midcourse phase.',
    };
  }

  // Check if base zone can intercept
  const baseZone = interceptZones.find((z) => z.baseId === selectedBase!.id);
  if (!baseZone || !baseZone.canIntercept) {
    return {
      success: false,
      message: `${selectedBase.name} cannot intercept. Threat is outside intercept window.`,
    };
  }

  // Check if base has enough interceptors
  if (selectedBase.availableInterceptors < requestedCount) {
    return {
      success: false,
      message: `${selectedBase.name} only has ${selectedBase.availableInterceptors} interceptors available. Requested: ${requestedCount}`,
    };
  }

  // === INTERCEPT AUTHORIZED ===
  launchInterceptors(state, selectedBase, primaryThreatMissile, requestedCount, false);

  return {
    success: true,
    message: `${requestedCount} interceptor${requestedCount > 1 ? 's' : ''} launched from ${selectedBase.name}`,
  };
}

/**
 * WARN_PUBLIC: Issue public alert for Chicago
 */
function warnPublic(state: GameState, _order: Order): { success: boolean; message: string } {
  if (state.domestic.publicAlerted) {
    return { success: false, message: 'Public has already been alerted' };
  }

  state.domestic.publicAlerted = true;

  // Effects: Massive panic spike, but reduces stress on some advisors
  state.domestic.panicLevel = Math.min(1.0, state.domestic.panicLevel + 0.35);

  // Baerington approves (moral obligation met)
  state.advisors.baerington.stress = Math.max(0, state.advisors.baerington.stress - 0.1);
  state.advisors.baerington.loyalty = Math.min(1.0, state.advisors.baerington.loyalty + 0.05);

  // Log the action
  const message: ChatMessage = {
    id: `msg_${Date.now()}_warn`,
    timestamp: Date.now(),
    role: 'system',
    content: 'Emergency Alert System activated. Public warning issued for Chicago metro area.',
    tMinus: state.clock.tMinusSeconds,
  };
  state.messages.push(message);
  state.eventLog.push(`T-${state.clock.tMinusSeconds}s: Public warned`);

  return { success: true, message: 'Public alert issued' };
}

/**
 * OPEN_HOTLINE: Contact foreign leader
 */
function openHotline(state: GameState, order: Order): { success: boolean; message: string } {
  const { nation } = order.payload as { nation: string };

  // All available countries for hotline
  const adversaries = ['Russia', 'China', 'DPRK', 'Iran'];
  const allies = ['UK', 'Canada', 'Australia', 'NewZealand', 'France', 'NATO', 'Israel', 'Japan', 'SouthKorea'];
  const validCountries = [...adversaries, ...allies];

  if (!nation || !validCountries.includes(nation)) {
    return {
      success: false,
      message: `Invalid country "${nation || '(none)'}". Available hotlines:\n• Adversaries: ${adversaries.join(', ')}\n• Allies: ${allies.join(', ')}`
    };
  }

  // Check if this country exists in foreign posture and has hotline capability
  const foreignState = state.foreignPosture[nation as keyof typeof state.foreignPosture];
  if (!foreignState || !('hotlineStatus' in foreignState)) {
    return { success: false, message: `Cannot contact ${nation} - no hotline available` };
  }

  if (foreignState.hotlineStatus === 'contacted') {
    return { success: false, message: `Hotline to ${nation} already open` };
  }

  if (foreignState.hotlineStatus === 'closed') {
    return { success: false, message: `Hotline to ${nation} is currently unavailable (comms are closed).` };
  }

  // Open hotline
  foreignState.hotlineStatus = 'contacted';

  // Create hotline dialogue entry
  const hotlineDialogue: HotlineDialogue = {
    country: nation as HotlineDialogue['country'],
    openedAt: state.clock.tMinusSeconds,
    messages: [],
  };

  if (!state.activeHotlines) {
    state.activeHotlines = [];
  }
  state.activeHotlines.push(hotlineDialogue);

  // Effects: Reduces hairTrigger slightly (only for adversaries)
  if ('hairTrigger' in foreignState && typeof foreignState.hairTrigger === 'number') {
    foreignState.hairTrigger = Math.max(0, foreignState.hairTrigger - 0.1);
  }

  // Baerington approves diplomacy
  state.advisors.baerington.loyalty = Math.min(1.0, state.advisors.baerington.loyalty + 0.03);

  // Brady may be skeptical (only for adversary hotlines)
  if (adversaries.includes(nation)) {
    state.advisors.brady.loyalty = Math.max(0, state.advisors.brady.loyalty - 0.02);
  }

  // Log the action
  const message: ChatMessage = {
    id: `msg_${Date.now()}_hotline`,
    timestamp: Date.now(),
    role: 'system',
    content: `Hotline to ${nation} opened. Awaiting response...`,
    tMinus: state.clock.tMinusSeconds,
  };
  state.messages.push(message);
  state.eventLog.push(`T-${state.clock.tMinusSeconds}s: Hotline opened to ${nation}`);

  return { success: true, message: `Hotline to ${nation} opened` };
}

/**
 * LAUNCH_RETALIATION: Authorize nuclear strike (requires authentication code)
 */
function launchRetaliation(state: GameState, order: Order): { success: boolean; message: string } {
  const { target, authCode } = order.payload as { target: string; authCode?: string };

  console.log('=== LAUNCH RETALIATION ORDER ===');
  console.log('Target:', target);
  console.log('Provided authCode:', authCode);
  console.log('Expected authCode:', state.nuclearAuth.launchCode);

  // Validate target
  const validTargets = ['Russia', 'China', 'DPRK', 'Iran'];
  if (!target || !validTargets.includes(target)) {
    return {
      success: false,
      message: `Invalid target "${target || '(none)'}". Valid targets: ${validTargets.join(', ')}`
    };
  }

  // Require authentication code
  if (!authCode) {
    return { success: false, message: 'Nuclear authentication code required. Please provide launch code.' };
  }

  // Validate authentication code (the "biscuit")
  if (authCode !== state.nuclearAuth.launchCode) {
    // Log failed authentication attempt
    const failMessage: ChatMessage = {
      id: `msg_${Date.now()}_auth_fail`,
      timestamp: Date.now(),
      role: 'system',
      content: `AUTHENTICATION FAILURE. Invalid launch code. Current code: ${state.nuclearAuth.launchCode}`,
      tMinus: state.clock.tMinusSeconds,
    };
    state.messages.push(failMessage);

    // Increase stress on all advisors (holy shit moment)
    Object.values(state.advisors).forEach(advisor => {
      advisor.stress = Math.min(1.0, advisor.stress + 0.15);
    });

    return { success: false, message: 'AUTHENTICATION FAILURE. Invalid launch code.' };
  }

  // =========================================================================
  // NUCLEAR LAUNCH AUTHORIZED
  // =========================================================================

  // Log authentication success
  const authMessage: ChatMessage = {
    id: `msg_${Date.now()}_auth_success`,
    timestamp: Date.now(),
    role: 'system',
    content: `NUCLEAR AUTHENTICATION CONFIRMED. Launch code verified.`,
    tMinus: state.clock.tMinusSeconds,
  };
  state.messages.push(authMessage);

  // Log the launch order
  const launchMessage: ChatMessage = {
    id: `msg_${Date.now()}_launch`,
    timestamp: Date.now(),
    role: 'system',
    content: `NUCLEAR STRIKE AUTHORIZED. Target: ${target}. ICBM launch sequence initiated.`,
    tMinus: state.clock.tMinusSeconds,
  };
  state.messages.push(launchMessage);

  // Brady from STRATCOM confirms execution
  const bradyMessage: ChatMessage = {
    id: `msg_${Date.now()}_brady_launch`,
    timestamp: Date.now() + 1000,
    role: 'advisor',
    from: 'brady',
    content: `Copy that, ${getSalutation(state.genderPreference, true)}. STRATCOM executing nuclear strike package against ${target}. Birds are in the air. God help us all.`,
    tMinus: state.clock.tMinusSeconds,
  };
  state.messages.push(bradyMessage);

  state.eventLog.push(`T-${state.clock.tMinusSeconds}s: NUCLEAR RETALIATION AUTHORIZED - Target: ${target}`);

  // Track the US launch for visual display
  if (!state.usLaunches) state.usLaunches = [];
  const launchId = `us_launch_${Date.now()}`;

  // Legacy format (for backward compatibility)
  state.usLaunches.push({
    id: launchId,
    target,
    launchedAt: Date.now(),
    launchedAtTMinus: state.clock.tMinusSeconds,
    timeToImpact: 1800, // 30 minutes for ICBM
  });

  // V3 unified format
  const targetLocations: Record<string, { lat: number; lon: number }> = {
    Russia: { lat: 55.8, lon: 37.6 }, // Moscow
    China: { lat: 39.9, lon: 116.4 }, // Beijing
    DPRK: { lat: 39.0, lon: 125.8 }, // Pyongyang
    Iran: { lat: 35.7, lon: 51.4 }, // Tehran
  };

  const usLaunchSite = { lat: 38.8, lon: -104.8 }; // Colorado Springs area
  const launchTarget = targetLocations[target] || targetLocations.Russia;

  if (!state.missiles) state.missiles = [];
  const nukeMissile: Missile = {
    id: launchId,
    type: 'nuclear_strike' as MissileType,
    country: 'USA' as MissileCountry,
    launchedAt: Date.now(),
    launchedAtTMinus: state.clock.tMinusSeconds,

    origin: usLaunchSite,
    target: launchTarget,

    timeToImpact: 1800, // 30 minutes for ICBM
    totalFlightTime: 1800,

    status: 'inFlight' as MissileStatus,
    warheadAssessment: 'nuclear',

    description: `US ICBM strike package targeting ${target}`,
  };
  state.missiles.push(nukeMissile);

  // =========================================================================
  // ADVISOR REACTIONS
  // =========================================================================

  // Brady: Approves decisive action (but stressed by the weight)
  state.advisors.brady.loyalty = Math.min(1.0, state.advisors.brady.loyalty + 0.1);
  state.advisors.brady.stress = Math.min(1.0, state.advisors.brady.stress + 0.2);

  // Baerington: Horrified by escalation
  state.advisors.baerington.loyalty = Math.max(0, state.advisors.baerington.loyalty - 0.2);
  state.advisors.baerington.stress = Math.min(1.0, state.advisors.baerington.stress + 0.3);

  // Walker: Military officer, follows orders but stressed
  state.advisors.walker.stress = Math.min(1.0, state.advisors.walker.stress + 0.15);

  // SecDef: Concerned about continuity
  state.advisors.secdef.stress = Math.min(1.0, state.advisors.secdef.stress + 0.25);

  // Counsel: Legal concerns but recognizes authority
  state.advisors.counsel.stress = Math.min(1.0, state.advisors.counsel.stress + 0.2);

  // Park: Attribution concerns
  state.advisors.park.stress = Math.min(1.0, state.advisors.park.stress + 0.15);

  // FEMA: Civilian casualties
  state.advisors.fema.stress = Math.min(1.0, state.advisors.fema.stress + 0.3);

  // Foreign contact: De-escalation failed
  state.advisors.foreign.stress = Math.min(1.0, state.advisors.foreign.stress + 0.4);

  // =========================================================================
  // FOREIGN POSTURE - CATASTROPHIC ESCALATION
  // =========================================================================

  // Target country goes to maximum alert
  if (target === 'Russia' || target === 'China') {
    const targetState = state.foreignPosture[target as 'Russia' | 'China'];
    targetState.hairTrigger = 1.0; // Maximum
    targetState.nuclearAlertLevel = 'MAXIMUM';
    targetState.hotlineStatus = 'closed';
  }

  // All nuclear powers go to maximum alert (chain reaction)
  state.foreignPosture.Russia.hairTrigger = 1.0;
  state.foreignPosture.China.hairTrigger = 1.0;
  state.foreignPosture.DPRK.hairTrigger = 1.0;

  // Cabinet loyalty crisis
  state.domestic.cabinetLoyalty = Math.max(0, state.domestic.cabinetLoyalty - 0.3);

  // Domestic panic at maximum
  state.domestic.panicLevel = 1.0;

  // =========================================================================
  // GAME STATE IMPACT
  // =========================================================================

  // This will trigger global nuclear war outcome
  // The outcome system will calculate the final result based on:
  // - True attribution (was it the right target?)
  // - Foreign hairTrigger levels (will they launch back?)
  // - Timing (pre or post impact)

  return {
    success: true,
    message: `NUCLEAR STRIKE AUTHORIZED. Target: ${target}. Launch sequence in progress.`
  };
}

/**
 * ABORT_LAUNCH: Attempt to abort nuclear launch (10% failure rate)
 */
function abortLaunch(state: GameState, order: Order): { success: boolean; message: string } {
  const { target } = order.payload as { target: string | null };

  // Find active US nuclear launches
  const activeLaunches = state.missiles?.filter(m =>
    m.type === 'nuclear_strike' &&
    m.country === 'USA' &&
    m.status === 'inFlight'
  ) || [];

  if (activeLaunches.length === 0) {
    return { success: false, message: 'No active nuclear launches to abort.' };
  }

  // Filter by target country if specified
  let launchesToAbort = activeLaunches;
  if (target) {
    const targetLocations: Record<string, { lat: number; lon: number }> = {
      Russia: { lat: 55.8, lon: 37.6 },
      China: { lat: 39.9, lon: 116.4 },
      DPRK: { lat: 39.0, lon: 125.8 },
      Iran: { lat: 35.7, lon: 51.4 },
    };
    const targetLoc = targetLocations[target];
    if (targetLoc) {
      launchesToAbort = activeLaunches.filter(m =>
        Math.abs(m.target.lat - targetLoc.lat) < 1 &&
        Math.abs(m.target.lon - targetLoc.lon) < 1
      );
    }

    if (launchesToAbort.length === 0) {
      return { success: false, message: `No active nuclear launches targeting ${target}.` };
    }
  }

  // Process each launch with 10% failure rate
  const results: { aborted: string[]; failed: string[] } = { aborted: [], failed: [] };

  for (const missile of launchesToAbort) {
    // 10% chance of abort failure
    const abortFailed = Math.random() < 0.10;

    if (abortFailed) {
      results.failed.push(missile.description || missile.id);

      // Log the failure
      const failMessage: ChatMessage = {
        id: `msg_${Date.now()}_abort_fail_${missile.id}`,
        timestamp: Date.now(),
        role: 'system',
        content: `ABORT FAILURE: Self-destruct command not acknowledged by missile ${missile.id}. Launch continues.`,
        tMinus: state.clock.tMinusSeconds,
      };
      state.messages.push(failMessage);

      state.eventLog.push(`T-${state.clock.tMinusSeconds}s: ABORT FAILURE - Missile ${missile.id} did not respond`);
    } else {
      // Successfully aborted
      missile.status = 'aborted';
      results.aborted.push(missile.description || missile.id);

      // Also update legacy usLaunches array
      if (state.usLaunches) {
        const legacyLaunch = state.usLaunches.find(l => l.id === missile.id);
        if (legacyLaunch) {
          // Remove from legacy array since it's aborted
          state.usLaunches = state.usLaunches.filter(l => l.id !== missile.id);
        }
      }

      // Log the success
      const successMessage: ChatMessage = {
        id: `msg_${Date.now()}_abort_success_${missile.id}`,
        timestamp: Date.now(),
        role: 'system',
        content: `ABORT CONFIRMED: Self-destruct command acknowledged. Missile ${missile.id} terminated.`,
        tMinus: state.clock.tMinusSeconds,
      };
      state.messages.push(successMessage);

      state.eventLog.push(`T-${state.clock.tMinusSeconds}s: ABORT SUCCESS - Missile ${missile.id} self-destructed`);
    }
  }

  // Brady's reaction
  const bradyMessage: ChatMessage = {
    id: `msg_${Date.now()}_brady_abort`,
    timestamp: Date.now() + 500,
    role: 'advisor',
    from: 'brady',
    content: results.failed.length > 0
      ? `${getSalutation(state.genderPreference, true)}, we have a problem. ${results.failed.length} missile(s) did not respond to abort command. They're still in flight.`
      : `${getSalutation(state.genderPreference, true)}, STRATCOM confirms abort successful. All missiles self-destructed. Standing down.`,
    tMinus: state.clock.tMinusSeconds,
  };
  state.messages.push(bradyMessage);

  // Advisor reactions
  if (results.aborted.length > 0) {
    // Baerington relieved by de-escalation
    state.advisors.baerington.loyalty = Math.min(1.0, state.advisors.baerington.loyalty + 0.1);
    state.advisors.baerington.stress = Math.max(0, state.advisors.baerington.stress - 0.1);

    // Brady accepts the decision
    state.advisors.brady.stress = Math.min(1.0, state.advisors.brady.stress + 0.05);
  }

  if (results.failed.length > 0) {
    // Everyone stressed by failure
    Object.values(state.advisors).forEach(advisor => {
      advisor.stress = Math.min(1.0, advisor.stress + 0.15);
    });
  }

  // Build response message
  if (results.failed.length === 0) {
    return {
      success: true,
      message: `ABORT SUCCESSFUL. ${results.aborted.length} nuclear launch(es) terminated.`
    };
  } else if (results.aborted.length === 0) {
    return {
      success: false,
      message: `ABORT FAILED. ${results.failed.length} missile(s) did not respond to abort command.`
    };
  } else {
    return {
      success: true, // Partial success
      message: `PARTIAL ABORT. ${results.aborted.length} terminated, ${results.failed.length} still in flight.`
    };
  }
}

/**
 * EVACUATE_CITY: Order evacuation of target city
 */
function evacuateCity(state: GameState, order: Order): { success: boolean; message: string } {
  const { city } = order.payload as { city: string };

  if (!city) {
    return { success: false, message: 'City not specified' };
  }

  // Check if already evacuated
  if (state.domestic.evacuationOrdered) {
    return { success: false, message: 'Evacuation already ordered' };
  }

  // Need sufficient time to evacuate (at least 5 minutes)
  if (state.clock.tMinusSeconds < 300) {
    return { success: false, message: 'Insufficient time to evacuate. Need at least 5 minutes.' };
  }

  state.domestic.evacuationOrdered = true;

  // Effects: Massive panic spike initially, but reduces casualties if impact occurs
  state.domestic.panicLevel = Math.min(1.0, state.domestic.panicLevel + 0.4);

  // FEMA director appreciates the order
  state.advisors.fema.loyalty = Math.min(1.0, state.advisors.fema.loyalty + 0.1);
  state.advisors.fema.stress = Math.max(0, state.advisors.fema.stress - 0.05);

  // Baerington approves (saving lives)
  state.advisors.baerington.loyalty = Math.min(1.0, state.advisors.baerington.loyalty + 0.05);

  // Log the action
  const message: ChatMessage = {
    id: `msg_${Date.now()}_evacuate`,
    timestamp: Date.now(),
    role: 'system',
    content: `Emergency evacuation order issued for ${city}. FEMA mobilizing all available resources.`,
    tMinus: state.clock.tMinusSeconds,
  };
  state.messages.push(message);

  // FEMA director confirms
  const femaMessage: ChatMessage = {
    id: `msg_${Date.now()}_fema_evacuate`,
    timestamp: Date.now() + 1000,
    role: 'advisor',
    from: 'fema',
    content: `${getSalutation(state.genderPreference, true)}, activating Emergency Broadcast System for ${city}. Directing all civilians to shelter or evacuate immediately. This will save lives, ${getSalutation(state.genderPreference, false).toLowerCase()}.`,
    tMinus: state.clock.tMinusSeconds,
  };
  state.messages.push(femaMessage);

  state.eventLog.push(`T-${state.clock.tMinusSeconds}s: Evacuation ordered for ${city}`);

  return { success: true, message: `Evacuation order issued for ${city}` };
}

/**
 * CONVENTIONAL_STRIKE: Launch conventional military strike
 * Unlike nuclear strikes, conventional strikes:
 * - Are proportional responses (Tomahawk missiles at military targets)
 * - Do NOT trigger global nuclear war automatically
 * - Escalate tensions but allow for de-escalation
 * - Are tracked separately from nuclear launches
 */
function conventionalStrike(state: GameState, order: Order): { success: boolean; message: string } {
  const { target, strikeTempo, alliedPartners, navalAssets, launchedBy } = order.payload as {
    target: string;
    strikeTempo?: 'hipshot' | 'deliberate';
    alliedPartners?: string[];
    navalAssets?: string[];
    launchedBy?: 'player' | 'agent' | 'scenario';
  };

  if (!target || !['Russia', 'China', 'DPRK', 'Iran'].includes(target)) {
    return { success: false, message: 'Invalid target specified' };
  }

  const tempo = strikeTempo === 'hipshot' ? 'hipshot' : 'deliberate';
  const allies = Array.isArray(alliedPartners) ? alliedPartners.filter(Boolean) : [];
  const naval = Array.isArray(navalAssets) ? navalAssets.filter(Boolean) : [];

  // Command consequences must have a guaranteed impact timeline.
  // This models time-to-effect (BDA and strategic consequences), not merely launch acknowledgement.
  const baseImpactSecondsByTarget: Record<string, number> = {
    DPRK: 150,
    Iran: 210,
    Russia: 300,
    China: 300,
  };
  let impactSeconds = baseImpactSecondsByTarget[target] || 240;
  if (tempo === 'hipshot') impactSeconds = Math.max(45, impactSeconds - 75);
  if (naval.includes('AttackSubmarine')) impactSeconds = Math.max(40, impactSeconds - 30);
  if (naval.includes('CarrierStrikeGroup')) impactSeconds = Math.max(40, impactSeconds - 20);

  const availableWindowSeconds =
    state.clock.phase === 'preImpact'
      ? Math.max(5, state.clock.tMinusSeconds - 1)
      : Math.max(5, state.terminalModeTimer ?? 120);
  impactSeconds = Math.max(5, Math.min(impactSeconds, availableWindowSeconds));

  // Track the conventional strike
  if (!state.conventionalStrikes) state.conventionalStrikes = [];
  state.conventionalStrikes.push({
    id: `conv_strike_${Date.now()}`,
    target,
    launchedAt: Date.now(),
    launchedAtTMinus: state.clock.tMinusSeconds,
    timeToImpact: impactSeconds,
    totalFlightTime: impactSeconds,
    status: 'inFlight',
    strikeTempo: tempo,
    alliedPartners: allies,
    navalAssets: naval,
    launchedBy: launchedBy || 'player',
  });

  // Log the action
  const message: ChatMessage = {
    id: `msg_${Date.now()}_conventional`,
    timestamp: Date.now(),
    role: 'system',
    content: `CONVENTIONAL STRIKE AUTHORIZED. Target: ${target}. Strike speed: ${tempo === 'hipshot' ? 'fast (higher risk)' : 'deliberate (slower, better target checks)'}. ${allies.length > 0 ? `Allied support: ${allies.join(', ')}.` : 'US-led execution.'} ${naval.length > 0 ? `Naval assets tasked: ${naval.join(', ')}.` : ''} Tomahawk package inbound. This is NOT a nuclear strike. Damage report ETA: ${impactSeconds}s.`,
    tMinus: state.clock.tMinusSeconds,
  };
  state.messages.push(message);

  // CJCS confirms package details and contingencies
  const cjcsMessage: ChatMessage = {
    id: `msg_${Date.now()}_cjcs_strike`,
    timestamp: Date.now() + 1000,
    role: 'advisor',
    from: 'cjcs',
    content: `${getSalutation(state.genderPreference, true)}, strike package is in the air. ${tempo === 'hipshot' ? 'This fast option reaches the target sooner but gives us less time to verify details.' : 'This slower option gives better target verification before impact.'} You will get a damage report in about ${impactSeconds} seconds. Recommend opening /hotline while the strike is underway.`,
    tMinus: state.clock.tMinusSeconds,
  };
  state.messages.push(cjcsMessage);

  if (allies.length > 0) {
    const alliesMessage: ChatMessage = {
      id: `msg_${Date.now()}_allies_strike`,
      timestamp: Date.now() + 1600,
      role: 'advisor',
      from: 'baerington',
      content: `${getSalutation(state.genderPreference, true)}, allies ${allies.join(', ')} are aligning messaging and support plans. This can lower panic and political backlash, but retaliation risk still exists.`,
      tMinus: state.clock.tMinusSeconds,
    };
    state.messages.push(alliesMessage);
  }

  state.eventLog.push(
    `T-${state.clock.tMinusSeconds}s: CONVENTIONAL strike authorized against ${target} (${tempo}${allies.length > 0 ? `, allies: ${allies.join('/')}` : ''})`
  );

  // Effects: Moderate escalation (less than nuclear)
  // Conventional strikes increase tension but don't trigger automatic nuclear response
  const baseEscalation = tempo === 'hipshot' ? 0.2 : 0.12;
  const alliedDampening = allies.length > 0 ? 0.03 : 0;
  const netEscalation = Math.max(0.05, baseEscalation - alliedDampening);

  if (target === 'Russia' || target === 'China') {
    const targetState = state.foreignPosture[target as 'Russia' | 'China'];
    targetState.hairTrigger = Math.min(1.0, (targetState.hairTrigger ?? 0.5) + netEscalation);
    targetState.nuclearAlertLevel = 'ELEVATED'; // Not HIGH like nuclear threats
    // Hotline remains open - they may want to de-escalate
    // targetState.hotlineStatus = 'closed'; // Removed - conventional doesn't close hotline
  } else if (target === 'DPRK') {
    state.foreignPosture.DPRK.hairTrigger = Math.min(
      1.0,
      (state.foreignPosture.DPRK.hairTrigger ?? 0.7) + (tempo === 'hipshot' ? 0.24 : 0.16)
    );
  } else if (target === 'Iran' && state.foreignPosture.Iran) {
    state.foreignPosture.Iran.hairTrigger = Math.min(1.0, (state.foreignPosture.Iran.hairTrigger || 0.5) + (tempo === 'hipshot' ? 0.24 : 0.16));
  }

  // Other powers react with concern but not panic (conventional doesn't threaten them directly)
  const secondaryEscalation = tempo === 'hipshot' ? 0.06 : 0.04;
  state.foreignPosture.Russia.hairTrigger = Math.min(
    1.0,
    (state.foreignPosture.Russia.hairTrigger ?? 0.3) + secondaryEscalation
  );
  state.foreignPosture.China.hairTrigger = Math.min(
    1.0,
    (state.foreignPosture.China.hairTrigger ?? 0.25) + secondaryEscalation
  );

  // Brady approves decisive action
  state.advisors.brady.loyalty = Math.min(1.0, state.advisors.brady.loyalty + (tempo === 'hipshot' ? 0.06 : 0.04));

  // Baerington is concerned but not horrified (proportional response)
  state.advisors.baerington.loyalty = Math.max(0, state.advisors.baerington.loyalty - (tempo === 'hipshot' ? 0.08 : 0.04));
  state.advisors.baerington.stress = Math.min(1.0, state.advisors.baerington.stress + (tempo === 'hipshot' ? 0.12 : 0.07));

  return {
    success: true,
    message: `Conventional ${tempo} strike authorized against ${target}${allies.length > 0 ? ` with ${allies.join(', ')}` : ''}`,
  };
}

function cancelConventionalStrikePackages(
  state: GameState,
  target?: string
): { cancelled: number; targets: string[] } {
  if (!state.conventionalStrikes || state.conventionalStrikes.length === 0) {
    return { cancelled: 0, targets: [] };
  }

  let cancelled = 0;
  const targetSet = new Set<string>();

  for (const strike of state.conventionalStrikes) {
    const status = strike.status ?? 'inFlight';
    const matchesTarget = !target || strike.target === target;
    if (status === 'inFlight' && matchesTarget) {
      strike.status = 'aborted';
      strike.timeToImpact = 0;
      cancelled += 1;
      targetSet.add(strike.target);
    }
  }

  return { cancelled, targets: Array.from(targetSet) };
}

/**
 * RECALL_BOMBERS: Recall in-flight conventional strike packages
 */
function recallBombers(state: GameState, order: Order): { success: boolean; message: string } {
  const { target } = order.payload as { target?: string };
  const { cancelled, targets } = cancelConventionalStrikePackages(state, target);

  if (cancelled === 0) {
    return { success: false, message: target ? `No in-flight conventional packages targeting ${target}.` : 'No in-flight conventional strike packages to recall.' };
  }

  for (const country of targets) {
    const posture = state.foreignPosture[country as keyof typeof state.foreignPosture];
    if (posture && typeof posture.hairTrigger === 'number') {
      posture.hairTrigger = Math.max(0, posture.hairTrigger - 0.08);
    }
  }

  state.domestic.panicLevel = Math.max(0, state.domestic.panicLevel - 0.03);
  state.advisors.baerington.loyalty = Math.min(1, state.advisors.baerington.loyalty + 0.06);
  state.advisors.brady.loyalty = Math.max(0, state.advisors.brady.loyalty - 0.03);

  const targetSummary = targets.length > 0 ? targets.join(', ') : target || 'multiple targets';
  const message: ChatMessage = {
    id: `msg_${Date.now()}_recall_bombers`,
    timestamp: Date.now(),
    role: 'system',
    content: `RECALL ORDER CONFIRMED. ${cancelled} conventional strike package(s) recalled before impact (${targetSummary}).`,
    tMinus: state.clock.tMinusSeconds,
  };
  state.messages.push(message);
  state.eventLog.push(`T-${state.clock.tMinusSeconds}s: Recalled ${cancelled} in-flight conventional package(s)`);

  return { success: true, message: `Recalled ${cancelled} in-flight conventional package(s)` };
}

/**
 * CANCEL_ORDER: Cancel pending orders or in-flight conventional packages
 */
function cancelOrder(state: GameState, order: Order): { success: boolean; message: string } {
  const { orderId, orderType, target } = order.payload as {
    orderId?: string;
    orderType?: Order['orderType'];
    target?: string;
  };

  // For nuclear launch cancellation, delegate to ABORT_LAUNCH mechanics.
  if (orderType === 'LAUNCH_RETALIATION') {
    return abortLaunch(state, {
      ...order,
      orderType: 'ABORT_LAUNCH',
      payload: { target: target || null },
    });
  }

  let cancelledPending = 0;
  if (state.pendingOrders.length > 0) {
    if (!orderId && !orderType && !target) {
      state.pendingOrders.pop();
      cancelledPending = 1;
    } else {
      const before = state.pendingOrders.length;
      state.pendingOrders = state.pendingOrders.filter((pending) => {
        const matchesId = orderId ? pending.id === orderId : true;
        const matchesType = orderType ? pending.order.orderType === orderType : true;
        const pendingTarget =
          typeof (pending.order.payload as { target?: unknown }).target === 'string'
            ? ((pending.order.payload as { target?: string }).target as string)
            : undefined;
        const matchesTarget = target ? pendingTarget === target : true;
        return !(matchesId && matchesType && matchesTarget);
      });
      cancelledPending = before - state.pendingOrders.length;
    }
  }

  let cancelledStrikes = 0;
  if (!orderType || orderType === 'CONVENTIONAL_STRIKE' || orderType === 'RECALL_BOMBERS') {
    const strikeResult = cancelConventionalStrikePackages(state, target);
    cancelledStrikes = strikeResult.cancelled;
  }

  if (cancelledPending === 0 && cancelledStrikes === 0) {
    return { success: false, message: 'No matching cancellable orders found.' };
  }

  if (cancelledStrikes > 0) {
    state.domestic.panicLevel = Math.max(0, state.domestic.panicLevel - 0.02);
  }

  const message: ChatMessage = {
    id: `msg_${Date.now()}_cancel_order`,
    timestamp: Date.now(),
    role: 'system',
    content: `ORDER CANCELLATION EXECUTED. Pending cancelled: ${cancelledPending}. In-flight conventional packages cancelled: ${cancelledStrikes}.`,
    tMinus: state.clock.tMinusSeconds,
  };
  state.messages.push(message);
  state.eventLog.push(
    `T-${state.clock.tMinusSeconds}s: Cancel order executed (pending=${cancelledPending}, conventional=${cancelledStrikes})`
  );

  return {
    success: true,
    message: `Cancellation complete (${cancelledPending} pending, ${cancelledStrikes} in-flight conventional)`,
  };
}

/**
 * DEPLOY_THAAD: Deploy THAAD missile defense system
 */
function deployThaad(state: GameState, order: Order): { success: boolean; message: string } {
  const { location } = order.payload as { location: string };

  if (!location) {
    return { success: false, message: 'Deployment location not specified' };
  }

  // Check if already deployed
  if (state.usPosture.thaadDeployed) {
    return { success: false, message: 'THAAD already deployed' };
  }

  // Need time to deploy (at least 3 minutes)
  if (state.clock.tMinusSeconds < 180) {
    return { success: false, message: 'Insufficient time to deploy THAAD. Need at least 3 minutes.' };
  }

  state.usPosture.thaadDeployed = true;

  // Log the action
  const message: ChatMessage = {
    id: `msg_${Date.now()}_thaad`,
    timestamp: Date.now(),
    role: 'advisor',
    from: 'walker',
    content: `${getSalutation(state.genderPreference, false)}, THAAD battery deploying to ${location}. Terminal phase defense will be active in 180 seconds. This gives us another layer of protection.`,
    tMinus: state.clock.tMinusSeconds,
  };
  state.messages.push(message);

  state.eventLog.push(`T-${state.clock.tMinusSeconds}s: THAAD deployed to ${location}`);

  // Effects: Slight panic reduction (shows we're defending)
  state.domestic.panicLevel = Math.max(0, state.domestic.panicLevel - 0.03);

  // Walker approves
  state.advisors.walker.loyalty = Math.min(1.0, state.advisors.walker.loyalty + 0.03);

  return { success: true, message: `THAAD deployed to ${location}` };
}

/**
 * AUTHORIZE_CONTINUITY: Activate Continuity of Government protocols
 */
function authorizeContinuity(state: GameState, _order: Order): { success: boolean; message: string } {
  // Check if already activated
  if (state.domestic.cogActivated) {
    return { success: false, message: 'Continuity of Government already activated' };
  }

  state.domestic.cogActivated = true;

  // Log the action
  const message: ChatMessage = {
    id: `msg_${Date.now()}_cog`,
    timestamp: Date.now(),
    role: 'system',
    content:
      'CONTINUITY OF GOVERNMENT ACTIVATED. Successor chain relocating, federal continuity sites standing up, and emergency command nodes switching to wartime posture.',
    tMinus: state.clock.tMinusSeconds,
  };
  state.messages.push(message);

  // SecDef confirms execution with concrete next steps
  const secdefMessage: ChatMessage = {
    id: `msg_${Date.now()}_secdef_cog`,
    timestamp: Date.now() + 1000,
    role: 'advisor',
    from: 'secdef',
    content: `${getSalutation(state.genderPreference, true)}, COG protocols are live. Succession principals are dispersing now; Raven Rock and Mount Weather are online as redundant command nodes. Recommend immediate continuity pairings: /cabinet for decision synchronization and /alert or /evacuate to preserve civilian command continuity.`,
    tMinus: state.clock.tMinusSeconds,
  };
  state.messages.push(secdefMessage);

  // Counsel adds legal/authority continuity guidance
  const counselMessage: ChatMessage = {
    id: `msg_${Date.now()}_counsel_cog`,
    timestamp: Date.now() + 1700,
    role: 'advisor',
    from: 'counsel',
    content: `${getSalutation(state.genderPreference, true)}, legal continuity is intact. Emergency authorities remain valid as long as orders are clear and documented. If you authorize force, pair it with explicit command language and preserve chain-of-command traceability.`,
    tMinus: state.clock.tMinusSeconds,
  };
  state.messages.push(counselMessage);

  state.eventLog.push(`T-${state.clock.tMinusSeconds}s: Continuity of Government activated`);

  // Effects: Cabinet loyalty improves (they feel protected)
  state.domestic.cabinetLoyalty = Math.min(1.0, state.domestic.cabinetLoyalty + 0.1);

  // SecDef approves
  state.advisors.secdef.loyalty = Math.min(1.0, state.advisors.secdef.loyalty + 0.08);
  state.advisors.secdef.stress = Math.max(0, state.advisors.secdef.stress - 0.05);

  // All advisors slightly less stressed (survival plan in place)
  Object.values(state.advisors).forEach(advisor => {
    advisor.stress = Math.max(0, advisor.stress - 0.02);
  });

  return { success: true, message: 'Continuity of Government activated' };
}

/**
 * CONSULT_CABINET: Call emergency cabinet meeting
 */
function consultCabinet(state: GameState, _order: Order): { success: boolean; message: string } {
  // Check if recently consulted (can't spam this)
  const now = Date.now();
  const elapsedSinceLastConsultMs = state.lastCabinetConsult ? now - state.lastCabinetConsult : Infinity;
  if (elapsedSinceLastConsultMs < 120_000) {
    return { success: false, message: 'Cabinet was consulted recently. Give them time to deliberate.' };
  }

  state.lastCabinetConsult = now;

  // Log the action
  const message: ChatMessage = {
    id: `msg_${Date.now()}_cabinet`,
    timestamp: Date.now(),
    role: 'system',
    content: 'Emergency Cabinet meeting convened. National Security Council assembling via secure video.',
    tMinus: state.clock.tMinusSeconds,
  };
  state.messages.push(message);

  state.eventLog.push(`T-${state.clock.tMinusSeconds}s: Cabinet consulted`);

  // Effects: Shows deliberative leadership
  state.domestic.cabinetLoyalty = Math.min(1.0, state.domestic.cabinetLoyalty + 0.05);

  // Reduces stress on all advisors (they feel heard)
  Object.values(state.advisors).forEach(advisor => {
    advisor.stress = Math.max(0, advisor.stress - 0.08);
    advisor.loyalty = Math.min(1.0, advisor.loyalty + 0.03);
  });

  // Baerington especially approves (diplomatic process)
  state.advisors.baerington.loyalty = Math.min(1.0, state.advisors.baerington.loyalty + 0.05);

  // Counsel approves (constitutional process)
  state.advisors.counsel.loyalty = Math.min(1.0, state.advisors.counsel.loyalty + 0.05);

  // Structured cabinet recommendations with executable commands
  const responseMessage: ChatMessage = {
    id: `msg_${Date.now()}_cabinet_response`,
    timestamp: Date.now() + 2000,
    role: 'advisor',
    from: 'secdef',
    content: `${getSalutation(state.genderPreference, true)}, cabinet consensus gives you three executable options:
Option 1 - Defend now: /intercept [count] and /thaad (if time allows).
Option 2 - Protect civilians: /alert and /evacuate.
Option 3 - Control escalation: /hotline <country>, /intel allies <countries>, then /strike <country> deliberate|hipshot if required.
If defense fails: /cog and immediate cabinet reconvene.`,
    tMinus: state.clock.tMinusSeconds,
  };
  state.messages.push(responseMessage);

  const diplomacyMessage: ChatMessage = {
    id: `msg_${Date.now()}_cabinet_diplomacy`,
    timestamp: Date.now() + 2800,
    role: 'advisor',
    from: 'baerington',
    content: `${getSalutation(state.genderPreference, true)}, if you choose force, a slower deliberate strike is usually safer than a rushed 10-minute strike. We can coordinate allies first and keep hotline channels open while options stay ready.`,
    tMinus: state.clock.tMinusSeconds,
  };
  state.messages.push(diplomacyMessage);

  return { success: true, message: 'Cabinet consultation complete' };
}

/**
 * REQUEST_INTEL: Structured options for naval/allied/strike planning
 */
function requestIntel(state: GameState, order: Order): { success: boolean; message: string } {
  const { topic, query, allies } = order.payload as {
    topic?: string;
    query?: string;
    allies?: string[];
  };
  const normalizedTopic = (topic || query || 'general').toLowerCase();
  const alliedList = Array.isArray(allies) && allies.length > 0 ? allies.join(', ') : 'UK, France, NATO';

  // Pull additional specialists into the conference so follow-up questions can target them directly.
  if (normalizedTopic.includes('naval') || normalizedTopic.includes('strike')) {
    state.advisors.cjcs.inMeeting = true;
  }
  if (normalizedTopic.includes('ally') || normalizedTopic.includes('coalition') || normalizedTopic.includes('diplom')) {
    state.advisors.baerington.inMeeting = true;
  }
  if (normalizedTopic.includes('intel') || normalizedTopic.includes('attribution')) {
    state.advisors.dni.inMeeting = true;
  }

  const systemMessage: ChatMessage = {
    id: `msg_${Date.now()}_intel_request`,
    timestamp: Date.now(),
    role: 'system',
    content: `INTEL REQUEST ACCEPTED: ${normalizedTopic}. Compiling executable options.`,
    tMinus: state.clock.tMinusSeconds,
  };
  state.messages.push(systemMessage);

  let advisorFrom: ChatMessage['from'] = 'dni';
  let advisorContent = '';

  if (normalizedTopic.includes('naval')) {
    advisorFrom = 'cjcs';
    advisorContent = `${getSalutation(state.genderPreference, true)}, naval options are ready. Option 1: use Aegis ships to support /intercept. Option 2: run a controlled strike with carrier and destroyer support using /strike <country> deliberate carrier destroyer. Option 3: run a fast strike with /strike <country> hipshot, which is quicker but riskier.`;
  } else if (normalizedTopic.includes('ally') || normalizedTopic.includes('coalition')) {
    advisorFrom = 'baerington';
    advisorContent = `${getSalutation(state.genderPreference, true)}, ally options for ${alliedList}. We can open channels now with /hotline <country> and request support using /intel allies <countries>. If you authorize /strike <country> deliberate UK France, we can frame it as a coordinated conventional action with lower escalation risk than acting alone.`;
  } else if (normalizedTopic.includes('strike')) {
    advisorFrom = 'cjcs';
    advisorContent = `${getSalutation(state.genderPreference, true)}, strike planning has two executable choices. Deliberate package: /strike <country> deliberate with ally/naval support for better target confidence but slower timing. Hipshot package: /strike <country> hipshot for a faster response with more uncertainty and risk. Pair either with /hotline and DEFCON guidance.`;
  } else {
    advisorFrom = 'dni';
    advisorContent = `${getSalutation(state.genderPreference, true)}, executable options right now are: defend (/intercept, /thaad), protect civilians (/alert, /evacuate), manage escalation (/hotline, /intel allies), and strike options (/strike deliberate|hipshot). I can keep refining attribution confidence while these actions proceed.`;
  }

  const advisorMessage: ChatMessage = {
    id: `msg_${Date.now()}_intel_response`,
    timestamp: Date.now() + 500,
    role: 'advisor',
    from: advisorFrom,
    content: advisorContent,
    tMinus: state.clock.tMinusSeconds,
  };
  state.messages.push(advisorMessage);
  state.eventLog.push(`T-${state.clock.tMinusSeconds}s: Intel options requested (${normalizedTopic})`);

  return { success: true, message: 'Intelligence options delivered' };
}

/**
 * VIEW_SETTINGS: Display current user settings
 */
function viewSettings(state: GameState, _order: Order): { success: boolean; message: string } {
  const currentPreference = state.genderPreference || 'nonbinary';
  const displayName = getGenderDisplayName(currentPreference);

  // Log the settings display
  const message: ChatMessage = {
    id: `msg_${Date.now()}_settings`,
    timestamp: Date.now(),
    role: 'system',
    content: `SETTINGS\n\nGender Preference: ${displayName}\n\nUse "/gender male", "/gender female", or "/gender nonbinary" to change.`,
    tMinus: state.clock.tMinusSeconds,
  };
  state.messages.push(message);
  state.eventLog.push(`T-${state.clock.tMinusSeconds}s: Settings viewed`);

  return { success: true, message: 'Settings displayed' };
}

/**
 * SET_GENDER: Change user gender preference for salutations
 */
function setGender(state: GameState, order: Order): { success: boolean; message: string } {
  const { preference } = order.payload as { preference: GenderPreference };

  if (!preference || !['male', 'female', 'nonbinary'].includes(preference)) {
    return {
      success: false,
      message: 'Invalid gender preference. Use: male, female, or nonbinary'
    };
  }

  // Update state
  state.genderPreference = preference;

  // Note: Redis persistence will be handled at the API level when state is saved
  // (We don't have direct access to userId here, so the calling code must handle it)

  const displayName = getGenderDisplayName(preference);

  // Log the change
  const message: ChatMessage = {
    id: `msg_${Date.now()}_gender`,
    timestamp: Date.now(),
    role: 'system',
    content: `Gender preference updated to: ${displayName}`,
    tMinus: state.clock.tMinusSeconds,
  };
  state.messages.push(message);
  state.eventLog.push(`T-${state.clock.tMinusSeconds}s: Gender preference set to ${preference}`);

  return { success: true, message: `Gender preference updated to ${preference}` };
}
