import { GameState, Order, ChatMessage } from '../../shared/types/api';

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
 * AUTHORIZE_INTERCEPT: Launch missile interceptor
 */
function authorizeIntercept(
  state: GameState,
  _order: Order
): { success: boolean; message: string } {
  const primaryTrack = state.threatTracks[0];

  if (!primaryTrack) {
    return { success: false, message: 'No threat track to intercept' };
  }

  if (primaryTrack.interceptStatus !== 'none') {
    return { success: false, message: 'Intercept already attempted or in progress' };
  }

  // Launch intercept
  primaryTrack.interceptStatus = 'launched';

  // Log the action
  const message: ChatMessage = {
    id: `msg_${Date.now()}_intercept`,
    timestamp: Date.now(),
    role: 'advisor',
    from: 'walker',
    content: 'GBI launch authorized from Fort Greely. Time to intercept approximately 90 seconds.',
    tMinus: state.clock.tMinusSeconds,
  };
  state.messages.push(message);
  state.eventLog.push(`T-${state.clock.tMinusSeconds}s: GBI intercept authorized`);

  // Effects: reduces panic slightly, shows action
  state.domestic.panicLevel = Math.max(0, state.domestic.panicLevel - 0.05);

  return { success: true, message: 'Intercept authorized' };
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

  if (!nation || !['Russia', 'China'].includes(nation)) {
    return { success: false, message: 'Invalid nation specified' };
  }

  const foreignState = state.foreignPosture[nation as 'Russia' | 'China'];

  if (foreignState.hotlineStatus === 'contacted') {
    return { success: false, message: `Hotline to ${nation} already open` };
  }

  // Open hotline
  foreignState.hotlineStatus = 'contacted';

  // Effects: Reduces hairTrigger slightly
  foreignState.hairTrigger = Math.max(0, foreignState.hairTrigger - 0.1);

  // Baerington approves diplomacy
  state.advisors.baerington.loyalty = Math.min(1.0, state.advisors.baerington.loyalty + 0.03);

  // Brady may be skeptical
  state.advisors.brady.loyalty = Math.max(0, state.advisors.brady.loyalty - 0.02);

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
