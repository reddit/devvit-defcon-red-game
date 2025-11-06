import express from 'express';
import {
  InitResponse,
  IncrementResponse,
  DecrementResponse,
  StartGameRequest,
  StartGameResponse,
  GameStatusResponse,
  SubmitOrderRequest,
  SubmitOrderResponse,
  TickRequest,
  TickResponse,
  ChatRequest,
  ChatResponse,
  ChatMessage,
} from '../shared/types/api';
import { redis, reddit, createServer, context, getServerPort, settings } from '@devvit/web/server';
import { createPost } from './core/post';
import { createSession, loadState, saveState, sanitizeStateForClient } from './game/state';
import { advanceTick, shouldAutoTick } from './game/tick';
import { applyOrder } from './game/orders';
import { checkEarlyEnding } from './game/outcomes';
import { generateAdvisorResponse, generateMultiAdvisorResponse, initGemini } from './ai/gemini';

const app = express();

// Lazy initialization of Gemini API key from settings
let geminiInitialized = false;
async function ensureGeminiInitialized() {
  if (!geminiInitialized) {
    try {
      const apiKey = await settings.get('geminiApiKey');
      if (apiKey) {
        initGemini(apiKey as string);
        console.log('Gemini API initialized successfully');
      } else {
        console.warn('Gemini API key not configured. AI responses will use fallback text.');
      }
      geminiInitialized = true;
    } catch (error) {
      console.error('Failed to initialize Gemini API:', error);
    }
  }
}

// Middleware for JSON body parsing
app.use(express.json());
// Middleware for URL-encoded body parsing
app.use(express.urlencoded({ extended: true }));
// Middleware for plain text body parsing
app.use(express.text());

const router = express.Router();

// ============================================================================
// GAME API ROUTES
// ============================================================================

/**
 * POST /api/game/start - Start a new game session
 */
router.post<unknown, StartGameResponse | { error: string }, StartGameRequest>(
  '/api/game/start',
  async (req, res): Promise<void> => {
    try {
      const { config } = req.body;

      if (!config || !config.initialTimeToImpactMinutes) {
        res.status(400).json({ error: 'Invalid game configuration' });
        return;
      }

      const state = await createSession(config);

      res.json({
        sessionId: state.sessionId,
        state: sanitizeStateForClient(state),
      });
    } catch (error) {
      console.error('Error starting game:', error);
      res.status(500).json({ error: 'Failed to start game' });
    }
  }
);

/**
 * GET /api/game/status - Get current game state
 */
router.get<unknown, GameStatusResponse | { error: string }>(
  '/api/game/status',
  async (req, res): Promise<void> => {
    try {
      const sessionId = req.query.sessionId as string;

      if (!sessionId) {
        res.status(400).json({ error: 'Session ID required' });
        return;
      }

      let state = await loadState(sessionId);

      if (!state) {
        res.status(404).json({ error: 'Session not found' });
        return;
      }

      // Auto-tick if enough time has passed
      if (shouldAutoTick(state)) {
        state = await advanceTick(state);
        await saveState(state);
      }

      res.json({ state: sanitizeStateForClient(state) });
    } catch (error) {
      console.error('Error getting game status:', error);
      res.status(500).json({ error: 'Failed to get game status' });
    }
  }
);

/**
 * POST /api/game/tick - Manually advance simulation
 */
router.post<unknown, TickResponse | { error: string }, TickRequest>(
  '/api/game/tick',
  async (req, res): Promise<void> => {
    try {
      const { sessionId } = req.body;

      if (!sessionId) {
        res.status(400).json({ error: 'Session ID required' });
        return;
      }

      let state = await loadState(sessionId);

      if (!state) {
        res.status(404).json({ error: 'Session not found' });
        return;
      }

      state = await advanceTick(state);
      await saveState(state);

      res.json({ state: sanitizeStateForClient(state) });
    } catch (error) {
      console.error('Error advancing tick:', error);
      res.status(500).json({ error: 'Failed to advance tick' });
    }
  }
);

/**
 * POST /api/game/order - Submit a player order
 */
router.post<unknown, SubmitOrderResponse | { error: string }, SubmitOrderRequest>(
  '/api/game/order',
  async (req, res): Promise<void> => {
    try {
      const { sessionId, order } = req.body;

      if (!sessionId || !order) {
        res.status(400).json({ error: 'Session ID and order required' });
        return;
      }

      const state = await loadState(sessionId);

      if (!state) {
        res.status(404).json({ error: 'Session not found' });
        return;
      }

      const result = applyOrder(state, order);

      if (!result.success) {
        res.status(400).json({ error: result.message });
        return;
      }

      // Check for early ending conditions
      checkEarlyEnding(state);

      await saveState(state);

      res.json({
        success: true,
        message: result.message,
      });
    } catch (error) {
      console.error('Error applying order:', error);
      res.status(500).json({ error: 'Failed to apply order' });
    }
  }
);

/**
 * POST /api/game/chat - Conference-call mode: all advisors can respond
 */
router.post<unknown, ChatResponse | { error: string }, ChatRequest>(
  '/api/game/chat',
  async (req, res): Promise<void> => {
    try {
      // Ensure Gemini is initialized
      await ensureGeminiInitialized();

      const { sessionId, question } = req.body;

      if (!sessionId || !question) {
        res.status(400).json({ error: 'Session ID and question required' });
        return;
      }

      const state = await loadState(sessionId);

      if (!state) {
        res.status(404).json({ error: 'Session not found' });
        return;
      }

      // Add player message
      const playerMessage: ChatMessage = {
        id: `msg_${Date.now()}_player`,
        timestamp: Date.now(),
        role: 'player',
        content: question,
        tMinus: state.clock.tMinusSeconds,
      };
      state.messages.push(playerMessage);

      // Generate multi-agent responses with intent detection
      const { responses, detectedIntents } = await generateMultiAdvisorResponse(state, question);

      // Execute detected intents (orders)
      for (const intent of detectedIntents) {
        console.log(`Executing order: ${intent.orderType}`, intent.params);
        const order = {
          orderType: intent.orderType,
          payload: intent.params,
          timestamp: Date.now(),
        };
        const result = applyOrder(state, order);

        // Add system message about order execution
        if (result.success) {
          const systemMsg: ChatMessage = {
            id: `msg_${Date.now()}_system_order`,
            timestamp: Date.now(),
            role: 'system',
            content: `[ORDER EXECUTED: ${intent.orderType}${result.message ? ' - ' + result.message : ''}]`,
            tMinus: state.clock.tMinusSeconds,
          };
          state.messages.push(systemMsg);
        }
      }

      // Add advisor responses
      const respondingAdvisors = responses.filter((r) => r.shouldRespond && r.message);
      for (const response of respondingAdvisors) {
        const advisorMessage: ChatMessage = {
          id: `msg_${Date.now()}_${response.advisorId}`,
          timestamp: Date.now(),
          role: 'advisor',
          from: response.advisorId,
          content: response.message!,
          tMinus: state.clock.tMinusSeconds,
        };
        state.messages.push(advisorMessage);
      }

      // Check for early ending conditions after orders
      if (detectedIntents.length > 0) {
        checkEarlyEnding(state);
      }

      await saveState(state);

      // Return first advisor message for backward compatibility
      const firstResponse = state.messages.find(
        (m) => m.role === 'advisor' && m.timestamp > playerMessage.timestamp
      );

      res.json({
        message: firstResponse || {
          id: `msg_${Date.now()}_system`,
          timestamp: Date.now(),
          role: 'system',
          content: 'Acknowledged.',
          tMinus: state.clock.tMinusSeconds,
        },
      });
    } catch (error) {
      console.error('Error handling chat:', error);
      res.status(500).json({ error: 'Failed to process chat message' });
    }
  }
);

// ============================================================================
// LEGACY COUNTER API ROUTES (keeping for now)
// ============================================================================

router.get<{ postId: string }, InitResponse | { status: string; message: string }>(
  '/api/init',
  async (_req, res): Promise<void> => {
    const { postId } = context;

    if (!postId) {
      console.error('API Init Error: postId not found in devvit context');
      res.status(400).json({
        status: 'error',
        message: 'postId is required but missing from context',
      });
      return;
    }

    try {
      const [count, username] = await Promise.all([
        redis.get('count'),
        reddit.getCurrentUsername(),
      ]);

      res.json({
        type: 'init',
        postId: postId,
        count: count ? parseInt(count) : 0,
        username: username ?? 'anonymous',
      });
    } catch (error) {
      console.error(`API Init Error for post ${postId}:`, error);
      let errorMessage = 'Unknown error during initialization';
      if (error instanceof Error) {
        errorMessage = `Initialization failed: ${error.message}`;
      }
      res.status(400).json({ status: 'error', message: errorMessage });
    }
  }
);

router.post<{ postId: string }, IncrementResponse | { status: string; message: string }, unknown>(
  '/api/increment',
  async (_req, res): Promise<void> => {
    const { postId } = context;
    if (!postId) {
      res.status(400).json({
        status: 'error',
        message: 'postId is required',
      });
      return;
    }

    res.json({
      count: await redis.incrBy('count', 1),
      postId,
      type: 'increment',
    });
  }
);

router.post<{ postId: string }, DecrementResponse | { status: string; message: string }, unknown>(
  '/api/decrement',
  async (_req, res): Promise<void> => {
    const { postId } = context;
    if (!postId) {
      res.status(400).json({
        status: 'error',
        message: 'postId is required',
      });
      return;
    }

    res.json({
      count: await redis.incrBy('count', -1),
      postId,
      type: 'decrement',
    });
  }
);

router.post('/internal/on-app-install', async (_req, res): Promise<void> => {
  try {
    const post = await createPost();

    res.json({
      status: 'success',
      message: `Post created in subreddit ${context.subredditName} with id ${post.id}`,
    });
  } catch (error) {
    console.error(`Error creating post: ${error}`);
    res.status(400).json({
      status: 'error',
      message: 'Failed to create post',
    });
  }
});

router.post('/internal/menu/post-create', async (_req, res): Promise<void> => {
  try {
    const post = await createPost();

    res.json({
      navigateTo: `https://reddit.com/r/${context.subredditName}/comments/${post.id}`,
    });
  } catch (error) {
    console.error(`Error creating post: ${error}`);
    res.status(400).json({
      status: 'error',
      message: 'Failed to create post',
    });
  }
});

// Use router middleware
app.use(router);

// Get port from environment variable with fallback
const port = getServerPort();

const server = createServer(app);
server.on('error', (err) => console.error(`server error; ${err.stack}`));
server.listen(port);
