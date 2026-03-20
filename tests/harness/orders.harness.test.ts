import { describe, expect, it, vi } from 'vitest';
import { applyOrder } from '../../src/server/game/orders';
import { cloneHarnessState, createHarnessState } from './fixtures';

describe('Orders Harness', () => {
  it('returns structured naval COAs and pulls CJCS into meeting', () => {
    const state = createHarnessState();
    state.advisors.cjcs.inMeeting = false;

    const result = applyOrder(state, {
      orderType: 'REQUEST_INTEL',
      payload: { topic: 'naval' },
      timestamp: Date.now(),
    });

    expect(result.success).toBe(true);
    expect(state.advisors.cjcs.inMeeting).toBe(true);
    expect(
      state.messages.some(
        (m) => m.from === 'cjcs' && m.content.toLowerCase().includes('naval options are ready')
      )
    ).toBe(true);
  });

  it('cabinet consult returns executable lines of action', () => {
    const state = createHarnessState();

    const result = applyOrder(state, {
      orderType: 'CONSULT_CABINET',
      payload: {},
      timestamp: Date.now(),
    });

    expect(result.success).toBe(true);
    const secdefCabinet = state.messages.find(
      (m) => m.from === 'secdef' && m.content.toLowerCase().includes('cabinet consensus gives you three executable options')
    );
    expect(secdefCabinet).toBeDefined();
    expect(secdefCabinet?.content).toContain('/intercept');
    expect(secdefCabinet?.content).toContain('/hotline');
    expect(secdefCabinet?.content).toContain('/strike');
    expect(secdefCabinet?.content).toContain('/intel allies');
  });

  it('continuity activation emits detailed continuity + legal guidance', () => {
    const state = createHarnessState();

    const result = applyOrder(state, {
      orderType: 'AUTHORIZE_CONTINUITY',
      payload: {},
      timestamp: Date.now(),
    });

    expect(result.success).toBe(true);
    expect(state.domestic.cogActivated).toBe(true);
    expect(state.messages.some((m) => m.from === 'secdef' && m.content.includes('/cabinet'))).toBe(true);
    expect(
      state.messages.some((m) => m.from === 'counsel' && m.content.toLowerCase().includes('legal continuity'))
    ).toBe(true);
  });

  it('hipshot strikes escalate more than deliberate strikes', () => {
    const base = createHarnessState();
    const deliberateState = cloneHarnessState(base);
    const hipshotState = cloneHarnessState(base);

    const deliberateStart = deliberateState.foreignPosture.Russia.hairTrigger ?? 0;
    const hipshotStart = hipshotState.foreignPosture.Russia.hairTrigger ?? 0;

    const deliberate = applyOrder(deliberateState, {
      orderType: 'CONVENTIONAL_STRIKE',
      payload: { target: 'Russia', strikeTempo: 'deliberate' },
      timestamp: Date.now(),
    });
    const hipshot = applyOrder(hipshotState, {
      orderType: 'CONVENTIONAL_STRIKE',
      payload: { target: 'Russia', strikeTempo: 'hipshot' },
      timestamp: Date.now(),
    });

    expect(deliberate.success).toBe(true);
    expect(hipshot.success).toBe(true);

    const deliberateDelta = (deliberateState.foreignPosture.Russia.hairTrigger ?? 0) - deliberateStart;
    const hipshotDelta = (hipshotState.foreignPosture.Russia.hairTrigger ?? 0) - hipshotStart;
    expect(hipshotDelta).toBeGreaterThan(deliberateDelta);
  });

  it('opens ally hotline channels', () => {
    const state = createHarnessState();

    const result = applyOrder(state, {
      orderType: 'OPEN_HOTLINE',
      payload: { nation: 'UK' },
      timestamp: Date.now(),
    });

    expect(result.success).toBe(true);
    expect(state.activeHotlines.some((h) => h.country === 'UK')).toBe(true);
  });

  it('recalls in-flight conventional strike packages', () => {
    const state = createHarnessState();

    const launch = applyOrder(state, {
      orderType: 'CONVENTIONAL_STRIKE',
      payload: { target: 'DPRK', strikeTempo: 'hipshot' },
      timestamp: Date.now(),
    });
    expect(launch.success).toBe(true);

    const recall = applyOrder(state, {
      orderType: 'RECALL_BOMBERS',
      payload: { target: 'DPRK' },
      timestamp: Date.now(),
    });

    expect(recall.success).toBe(true);
    const strike = state.conventionalStrikes?.find((s) => s.target === 'DPRK');
    expect(strike?.status).toBe('aborted');
  });

  it('cancels pending orders and in-flight strike packages', () => {
    const state = createHarnessState();

    state.pendingOrders.push({
      id: 'pending_1',
      proposedAt: state.clock.tMinusSeconds,
      requiresAuthCode: false,
      requiresConfirmation: false,
      order: {
        orderType: 'CONVENTIONAL_STRIKE',
        payload: { target: 'Iran' },
        timestamp: Date.now(),
      },
      advisorReactions: [],
    });

    applyOrder(state, {
      orderType: 'CONVENTIONAL_STRIKE',
      payload: { target: 'Iran' },
      timestamp: Date.now(),
    });

    const cancel = applyOrder(state, {
      orderType: 'CANCEL_ORDER',
      payload: { orderType: 'CONVENTIONAL_STRIKE', target: 'Iran' },
      timestamp: Date.now(),
    });

    expect(cancel.success).toBe(true);
    expect(state.pendingOrders.length).toBe(0);
    expect(state.conventionalStrikes?.some((s) => s.target === 'Iran' && s.status === 'aborted')).toBe(true);
  });

  it('cabinet cooldown uses real-time windows', () => {
    vi.useFakeTimers();
    try {
      const state = createHarnessState();

      const first = applyOrder(state, {
        orderType: 'CONSULT_CABINET',
        payload: {},
        timestamp: Date.now(),
      });
      expect(first.success).toBe(true);

      const tooSoon = applyOrder(state, {
        orderType: 'CONSULT_CABINET',
        payload: {},
        timestamp: Date.now(),
      });
      expect(tooSoon.success).toBe(false);

      vi.advanceTimersByTime(120_000);
      const afterWindow = applyOrder(state, {
        orderType: 'CONSULT_CABINET',
        payload: {},
        timestamp: Date.now(),
      });
      expect(afterWindow.success).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });
});
