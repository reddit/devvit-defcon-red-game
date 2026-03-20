import { beforeEach, describe, expect, it } from 'vitest';
import { generateForeignLeaderResponse } from '../../src/server/ai/foreignLeader';
import { generateAdvisorResponse, initGemini } from '../../src/server/ai/gemini';
import { createHarnessState } from './fixtures';

describe('Advisor + Hotline Validation Harness', () => {
  beforeEach(() => {
    // Force fallback path so tests are deterministic and offline.
    initGemini('');
  });

  it('advisor fallback acknowledges neutralized threat state', async () => {
    const state = createHarnessState({ threatStatus: 'intercepted' });

    const response = await generateAdvisorResponse(state, 'walker', 'Status update');
    expect(response.toLowerCase()).toMatch(/neutralized|incoming missile was stopped/);
  });

  it('advisor fallback stops describing airborne threat after impact/phase change', async () => {
    const state = createHarnessState({ phase: 'terminalMode', threatStatus: 'impacted', tMinusSeconds: 0 });

    const response = await generateAdvisorResponse(state, 'brady', 'What now?');
    expect(response.toLowerCase()).toMatch(/no longer airborne|threat is over/);
  });

  it('ally hotline fallback returns concrete coordination language', async () => {
    const state = createHarnessState();

    const response = await generateForeignLeaderResponse(
      undefined,
      globalThis.fetch,
      state,
      'UK',
      [],
      'Can you coordinate conventional strike support and messaging with us?'
    );

    expect(response.toLowerCase()).toMatch(/coordinate|verification|deconfliction|support package/);
  });

  it('adversary hotline fallback remains deterrence-oriented for strike threats', async () => {
    const state = createHarnessState();

    const response = await generateForeignLeaderResponse(
      undefined,
      globalThis.fetch,
      state,
      'Russia',
      [],
      'If we strike, will you retaliate?'
    );

    expect(response.toLowerCase()).toContain('act of war');
  });
});
