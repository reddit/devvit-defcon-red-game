import { describe, expect, it } from 'vitest';
import { getCommandHelp, parseCommand } from '../../src/server/game/commandParser';

describe('Command Parser Harness', () => {
  it('parses slash commands with payloads', () => {
    const parsed = parseCommand('/intercept 3');

    expect(parsed.matched).toBe(true);
    expect(parsed.order?.orderType).toBe('AUTHORIZE_INTERCEPT');
    expect(parsed.order?.payload.interceptorCount).toBe(3);
  });

  it('parses plain-English directives as executable commands', () => {
    const parsed = parseCommand('Authorize intercept with three interceptors immediately');

    expect(parsed.matched).toBe(true);
    expect(parsed.order?.orderType).toBe('AUTHORIZE_INTERCEPT');
    expect(parsed.order?.payload.interceptorCount).toBe(3);
  });

  it('does not execute exploratory questions', () => {
    const parsed = parseCommand('Should we intercept now?');
    expect(parsed.matched).toBe(false);
  });

  it('parses deliberate strike metadata (tempo/allies/naval)', () => {
    const parsed = parseCommand(
      'Launch a deliberate strike on Iran with UK and France using carrier and destroyer support'
    );

    expect(parsed.matched).toBe(true);
    expect(parsed.order?.orderType).toBe('CONVENTIONAL_STRIKE');
    expect(parsed.order?.payload.target).toBe('Iran');
    expect(parsed.order?.payload.strikeTempo).toBe('deliberate');
    expect(parsed.order?.payload.alliedPartners).toEqual(expect.arrayContaining(['UK', 'France']));
    expect(parsed.order?.payload.navalAssets).toEqual(
      expect.arrayContaining(['CarrierStrikeGroup', 'AegisDestroyer'])
    );
  });

  it('supports allied and naval option requests without /allies command', () => {
    const alliesViaIntel = parseCommand('/intel allies UK France NATO');
    const alliesPlainEnglish = parseCommand('Coordinate with allies and give me coalition options');
    const naval = parseCommand('/naval carrier tasking');

    expect(alliesViaIntel.matched).toBe(true);
    expect(alliesViaIntel.order?.orderType).toBe('REQUEST_INTEL');
    expect(String(alliesViaIntel.order?.payload.topic || '')).toContain('allies');

    expect(alliesPlainEnglish.matched).toBe(true);
    expect(alliesPlainEnglish.order?.orderType).toBe('REQUEST_INTEL');

    expect(naval.matched).toBe(true);
    expect(naval.order?.orderType).toBe('REQUEST_INTEL');
    expect(naval.order?.payload.topic).toBe('naval');
  });

  it('rejects removed /allies command alias', () => {
    const parsed = parseCommand('/allies UK France NATO');
    expect(parsed.matched).toBe(true);
    expect(parsed.order).toBeUndefined();
    expect(parsed.feedback?.toLowerCase()).toContain('unknown command');
  });

  it('supports recall and cancel commands for order reversal', () => {
    const recall = parseCommand('/recall DPRK');
    const cancel = parseCommand('/cancel strike DPRK');

    expect(recall.matched).toBe(true);
    expect(recall.order?.orderType).toBe('RECALL_BOMBERS');
    expect(recall.order?.payload.target).toBe('DPRK');

    expect(cancel.matched).toBe(true);
    expect(cancel.order?.orderType).toBe('CANCEL_ORDER');
    expect(cancel.order?.payload.orderType).toBe('CONVENTIONAL_STRIKE');
    expect(cancel.order?.payload.target).toBe('DPRK');
  });

  it('supports declarative scenario action command surface', () => {
    const parsed = parseCommand('/action verify_launch_origin');
    expect(parsed.matched).toBe(true);
    expect(parsed.order?.orderType).toBe('EXECUTE_SCENARIO_ACTION');
    expect(parsed.order?.payload.actionId).toBe('verify_launch_origin');
  });

  it('exposes new capabilities in help text', () => {
    const help = getCommandHelp();
    expect(help).toContain('/intel');
    expect(help).toContain('/naval');
    expect(help).not.toContain('/allies');
    expect(help).toContain('/intel allies');
    expect(help).toContain('/recall');
    expect(help).toContain('/cancel');
    expect(help).toContain('/action');
    expect(help).toContain('Plain-English examples');
  });
});
