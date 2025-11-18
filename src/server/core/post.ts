import { context, reddit } from '@devvit/web/server';

export const createPost = async () => {
  const { subredditName } = context;
  if (!subredditName) {
    throw new Error('subredditName is required');
  }

  return await reddit.submitCustomPost({
    entry: 'default', // Use config screen as initial entrypoint
    splash: {
      // Splash Screen Configuration
      appDisplayName: 'DEFCON RED',
      backgroundUri: 'default-splash.png',
      buttonLabel: 'Start Simulation',
      description: 'Nuclear crisis simulation game',
      heading: 'DEFCON RED',
      appIconUri: 'default-icon.png',
    },
    postData: {
      gameState: 'initial',
      score: 0,
    },
    subredditName: subredditName,
    title: 'DEFCON RED - Nuclear Crisis Simulation',
  });
};
