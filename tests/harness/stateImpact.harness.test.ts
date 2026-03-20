import { describe, expect, it } from 'vitest';
import { applyOrder } from '../../src/server/game/orders';
import { advanceTick } from '../../src/server/game/tick';
import { selectScenarioV2 } from '../../src/shared/scenariosV2';
import { createHarnessState } from './fixtures';

describe('State Impact Harness', () => {
  it('conventional strike has guaranteed timed impact and resolves in state', async () => {
    const state = createHarnessState({ tMinusSeconds: 1200 });
    state.clock.tickSeconds = 30;

    const result = applyOrder(state, {
      orderType: 'CONVENTIONAL_STRIKE',
      payload: { target: 'DPRK', strikeTempo: 'hipshot', navalAssets: ['AttackSubmarine'] },
      timestamp: Date.now(),
    });

    expect(result.success).toBe(true);
    expect(state.conventionalStrikes?.[0]?.status).toBe('inFlight');
    expect((state.conventionalStrikes?.[0]?.timeToImpact ?? 0) > 0).toBe(true);
    const startingConfidence = state.threatTracks[0]?.confidenceLaunchOrigin?.DPRK ?? 0;

    for (let i = 0; i < 8; i += 1) {
      await advanceTick(state);
    }

    expect(state.conventionalStrikes?.[0]?.status).toBe('impacted');
    expect(state.messages.some((m) => m.content.includes('STRIKE RESULT'))).toBe(true);
    expect(state.conventionalStrikes?.[0]?.bda).toBeDefined();
    expect(state.conventionalStrikes?.[0]?.bda?.leadershipImpact).toMatch(/none|likely|confirmed/);
    expect(typeof state.conventionalStrikes?.[0]?.bda?.leadershipImpactConfidence).toBe('number');
    expect((state.threatTracks[0]?.confidenceLaunchOrigin?.DPRK ?? 0)).toBeGreaterThan(startingConfidence);
    expect(['degraded', 'disrupted', 'dark']).toContain(state.foreignPosture.DPRK.commsStatus || 'degraded');
  });

  it('scenario updates change posture and block closed hotlines', async () => {
    const state = createHarnessState({ tMinusSeconds: 841 });
    state.scenario = selectScenarioV2('rogue_dprk_slbm');
    state.foreignPosture.DPRK.hotlineStatus = 'contacted';
    state.activeHotlines.push({
      country: 'DPRK',
      openedAt: 900,
      messages: [],
    });

    await advanceTick(state);

    expect(state.foreignPosture.DPRK.commsStatus).toBe('dark');
    expect(state.foreignPosture.DPRK.hotlineStatus).toBe('closed');
    expect(state.activeHotlines.some((h) => h.country === 'DPRK')).toBe(false);

    const hotlineAttempt = applyOrder(state, {
      orderType: 'OPEN_HOTLINE',
      payload: { nation: 'DPRK' },
      timestamp: Date.now(),
    });
    expect(hotlineAttempt.success).toBe(false);
  });

  it('scenario-triggered agent orders execute once and mutate state', async () => {
    const state = createHarnessState({ tMinusSeconds: 1021 });
    state.scenario = selectScenarioV2('russian_false_flag');

    await advanceTick(state); // T-1020, event + agent OPEN_HOTLINE action

    expect(state.activeHotlines.filter((h) => h.country === 'Russia').length).toBe(1);
    expect(state.messages.some((m) => m.content.includes('AGENT ACTION EXECUTED: OPEN_HOTLINE'))).toBe(true);

    await advanceTick(state); // T-1019 (still in window, should dedupe)
    await advanceTick(state); // T-1018 (still in window, should dedupe)

    expect(state.activeHotlines.filter((h) => h.country === 'Russia').length).toBe(1);
  });
});
