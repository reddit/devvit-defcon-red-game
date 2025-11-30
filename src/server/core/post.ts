import { context, reddit } from '@devvit/web/server';
import { ScenarioId } from '../../shared/types/game';

// All available scenarios for random selection
const ALL_SCENARIOS: ScenarioId[] = [
  'rogue_dprk_slbm',
  'russian_false_flag',
  'pla_tech_demo',
  'iranian_proxy',
  'cyber_spoof',
  'us_accident',
];

export interface CreatePostOptions {
  scenarioId?: ScenarioId;
  configuredTime?: number; // in minutes
  title?: string;
}

export const createPost = async (options?: CreatePostOptions) => {
  const { subredditName } = context;
  if (!subredditName) {
    throw new Error('subredditName is required');
  }

  // Select random scenario if not specified
  const scenarioId = options?.scenarioId || ALL_SCENARIOS[Math.floor(Math.random() * ALL_SCENARIOS.length)];
  const configuredTime = options?.configuredTime || 31; // Default 31 minutes (realistic ICBM flight time)
  const title = options?.title || 'DEFCON RED - Nuclear Crisis Simulation';

  return await reddit.submitCustomPost({
    entry: 'default', // Use scenario briefing as initial entrypoint
    splash: {
      // Splash Screen Configuration
      appDisplayName: 'DEFCON RED',
      backgroundUri: 'default-splash.png',
      buttonLabel: 'View Briefing',
      description: 'Nuclear crisis simulation',
      heading: 'DEFCON RED',
      appIconUri: 'default-icon.png',
    },
    postData: {
      scenarioId,
      configuredTime,
    },
    subredditName: subredditName,
    title,
  });
};
