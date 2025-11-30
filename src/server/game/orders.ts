import { GameState, Order, ChatMessage, HotlineDialogue, GenderPreference } from '../../shared/types/api';
import { Missile, MissileType, MissileCountry, MissileStatus, InterceptBase } from '../../shared/types/game';
import {
  selectBestInterceptBase,
  calculateInterceptRendezvous,
} from './interceptGeometry';
import { getGenderDisplayName, getSalutation } from '../utils/salutation';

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
      case 'EVACUATE_CITY':
        return evacuateCity(state, order);
      case 'CONVENTIONAL_STRIKE':
        return conventionalStrike(state, order);
      case 'DEPLOY_THAAD':
        return deployThaad(state, order);
      case 'AUTHORIZE_CONTINUITY':
        return authorizeContinuity(state, order);
      case 'CONSULT_CABINET':
        return consultCabinet(state, order);
      case 'VIEW_SETTINGS':
        return viewSettings(state, order);
      case 'SET_GENDER':
        return setGender(state, order);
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
      state.foreignPosture.Russia.hairTrigger + 0.15
    );
    state.foreignPosture.China.hairTrigger = Math.min(
      1.0,
      state.foreignPosture.China.hairTrigger + 0.12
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
  const adversaries = ['Russia', 'China'];
  const allies = ['UK', 'France', 'NATO', 'Israel', 'Japan', 'SouthKorea'];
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

  // Open hotline
  foreignState.hotlineStatus = 'contacted';

  // Create hotline dialogue entry
  const hotlineDialogue: HotlineDialogue = {
    country: nation as 'Russia' | 'China',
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
 */
function conventionalStrike(state: GameState, order: Order): { success: boolean; message: string } {
  const { target } = order.payload as { target: string };

  if (!target || !['Russia', 'China', 'DPRK', 'Iran'].includes(target)) {
    return { success: false, message: 'Invalid target specified' };
  }

  // Log the action
  const message: ChatMessage = {
    id: `msg_${Date.now()}_conventional`,
    timestamp: Date.now(),
    role: 'system',
    content: `CONVENTIONAL STRIKE AUTHORIZED. Target: ${target} suspected launch sites. Tomahawk missiles inbound.`,
    tMinus: state.clock.tMinusSeconds,
  };
  state.messages.push(message);

  // SecDef confirms
  const secdefMessage: ChatMessage = {
    id: `msg_${Date.now()}_secdef_strike`,
    timestamp: Date.now() + 1000,
    role: 'advisor',
    from: 'secdef',
    content: `${getSalutation(state.genderPreference, true)}, strike package away. Conventional weapons only, but this is still an act of war. Expect escalation.`,
    tMinus: state.clock.tMinusSeconds,
  };
  state.messages.push(secdefMessage);

  state.eventLog.push(`T-${state.clock.tMinusSeconds}s: Conventional strike authorized against ${target}`);

  // Effects: Major escalation
  if (target === 'Russia' || target === 'China') {
    const targetState = state.foreignPosture[target as 'Russia' | 'China'];
    targetState.hairTrigger = Math.min(1.0, targetState.hairTrigger + 0.25);
    targetState.nuclearAlertLevel = 'HIGH';
    targetState.hotlineStatus = 'closed';
  }

  // Other powers react nervously
  state.foreignPosture.Russia.hairTrigger = Math.min(1.0, state.foreignPosture.Russia.hairTrigger + 0.15);
  state.foreignPosture.China.hairTrigger = Math.min(1.0, state.foreignPosture.China.hairTrigger + 0.15);

  // Brady approves decisive action
  state.advisors.brady.loyalty = Math.min(1.0, state.advisors.brady.loyalty + 0.05);

  // Baerington is horrified
  state.advisors.baerington.loyalty = Math.max(0, state.advisors.baerington.loyalty - 0.15);
  state.advisors.baerington.stress = Math.min(1.0, state.advisors.baerington.stress + 0.2);

  return { success: true, message: `Conventional strike authorized against ${target}` };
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
    content: 'CONTINUITY OF GOVERNMENT ACTIVATED. Designated survivors relocating to secure facilities.',
    tMinus: state.clock.tMinusSeconds,
  };
  state.messages.push(message);

  // SecDef confirms
  const secdefMessage: ChatMessage = {
    id: `msg_${Date.now()}_secdef_cog`,
    timestamp: Date.now() + 1000,
    role: 'advisor',
    from: 'secdef',
    content: `${getSalutation(state.genderPreference, true)}, COG protocols active. Line of succession secured. Raven Rock and Mount Weather are standing by.`,
    tMinus: state.clock.tMinusSeconds,
  };
  state.messages.push(secdefMessage);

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
  const timeSinceLastConsult = state.lastCabinetConsult
    ? state.clock.tMinusSeconds - state.lastCabinetConsult
    : Infinity;

  if (timeSinceLastConsult < 120) {
    return { success: false, message: 'Cabinet was consulted recently. Give them time to deliberate.' };
  }

  state.lastCabinetConsult = state.clock.tMinusSeconds;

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

  // Collective wisdom message
  const responseMessage: ChatMessage = {
    id: `msg_${Date.now()}_cabinet_response`,
    timestamp: Date.now() + 2000,
    role: 'advisor',
    from: 'secdef',
    content: `${getSalutation(state.genderPreference, true)}, the Cabinet stands with you. We'll get through this together. You have our full support for whatever decision you make.`,
    tMinus: state.clock.tMinusSeconds,
  };
  state.messages.push(responseMessage);

  return { success: true, message: 'Cabinet consultation complete' };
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

  return { success: true, message: `Gender preference updated to ${preference}` };
}
