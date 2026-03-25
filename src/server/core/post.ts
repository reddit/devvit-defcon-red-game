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

// Clickbait questions for each scenario (don't reveal actual scenario)
const SCENARIO_CLICKBAIT: Record<ScenarioId, string[]> = {
  'rogue_dprk_slbm': [
    'Can you stop it?',
    'What would you do?',
    'Will you launch?',
  ],
  'russian_false_flag': [
    'Who fired first?',
    'Trust the intel?',
    'Friend or foe?',
  ],
  'pla_tech_demo': [
    'Too fast to stop?',
    'New threat detected',
    'Can you react in time?',
  ],
  'iranian_proxy': [
    'Unknown origin',
    'Who is responsible?',
    'Retaliate or wait?',
  ],
  'cyber_spoof': [
    'Is it real?',
    'Trust your sensors?',
    'Glitch or attack?',
  ],
  'us_accident': [
    'Friendly fire?',
    'Abort or engage?',
    'Internal crisis',
  ],
};

/**
 * Generate a post title with date and clickbait hook
 * Format: "YYYY-MM-DD | Nuke inbound - [Clickbait Question]"
 */
function isBuiltInScenarioId(scenarioId: string): scenarioId is ScenarioId {
  return (ALL_SCENARIOS as string[]).includes(scenarioId);
}

function formatGeneratedScenarioLabel(scenarioId: string): string {
  return scenarioId
    .replace(/[_-]+/g, ' ')
    .trim()
    .replace(/\b\w/g, (char) => char.toUpperCase())
    .slice(0, 80);
}

function generatePostTitle(scenarioId: string): string {
  const today = new Date();
  const dateStr = today.toISOString().split('T')[0]; // YYYY-MM-DD
  if (isBuiltInScenarioId(scenarioId)) {
    const questions = SCENARIO_CLICKBAIT[scenarioId] || ['What would you do?'];
    const question = questions[Math.floor(Math.random() * questions.length)];
    return `${dateStr} | Nuke inbound - ${question}`;
  }

  const label = formatGeneratedScenarioLabel(scenarioId);
  return `${dateStr} | Crisis briefing - ${label || 'Generated Scenario'}`;
}

export interface CreatePostOptions {
  scenarioId?: string;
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
  const title = options?.title || generatePostTitle(scenarioId);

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
