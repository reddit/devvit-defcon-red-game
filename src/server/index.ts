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
import { checkEarlyEnding, resolveImpact } from './game/outcomes';
import { generateAdvisorResponse, generateMultiAdvisorResponse, generateSequentialResponses, initGemini } from './ai/gemini';
import { generateForeignLeaderResponse } from './ai/foreignLeader';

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
      console.log('=== CHAT REQUEST RECEIVED ===');
      console.log('Body:', req.body);

      // Ensure Gemini is initialized
      await ensureGeminiInitialized();

      const { sessionId, question } = req.body;

      if (!sessionId || !question) {
        console.error('Missing sessionId or question');
        res.status(400).json({ error: 'Session ID and question required' });
        return;
      }

      console.log('Loading state for session:', sessionId);
      const state = await loadState(sessionId);

      if (!state) {
        console.error('Session not found:', sessionId);
        res.status(404).json({ error: 'Session not found' });
        return;
      }

      console.log('State loaded successfully, generating responses...');

      // Add player message
      const playerMessage: ChatMessage = {
        id: `msg_${Date.now()}_player`,
        timestamp: Date.now(),
        role: 'player',
        content: question,
        tMinus: state.clock.tMinusSeconds,
      };
      state.messages.push(playerMessage);

      // V5: Generate SEQUENTIAL responses with STREAMING (responses appear as ready)
      console.log('Calling generateSequentialResponses (streaming)...');

      // Track messages added during streaming
      const streamedMessageIds: string[] = [];
      let streamConversationId = '';

      // Callback: Add messages to state immediately as they're ready and persist to Redis
      const onResponseReady = async (response: AdvisorResponse, conversationId: string) => {
        streamConversationId = conversationId;
        const messageTimestamp = Date.now();
        const messageId = `msg_${messageTimestamp}_${response.advisorId}`;

        const advisorMessage: ChatMessage = {
          id: messageId,
          timestamp: messageTimestamp,
          role: 'advisor',
          from: response.advisorId,
          content: response.message!,
          tMinus: state.clock.tMinusSeconds,
          conversationId,
          replyTo: streamedMessageIds.length === 0 ? [playerMessage.id] : [playerMessage.id, streamedMessageIds[streamedMessageIds.length - 1]],
        };

        state.messages.push(advisorMessage);
        streamedMessageIds.push(messageId);

        // CRITICAL: Save to Redis immediately so polling clients see it
        await saveState(state);

        console.log(`[STREAMING] ${response.advisorId} response saved to Redis (visible to polling clients now)`);
      };

      const { responses, detectedIntents, conversationId } = await generateSequentialResponses(
        state,
        question,
        onResponseReady
      );

      console.log('Sequential responses completed:', responses.length, 'intents:', detectedIntents.length);
      console.log('Conversation ID:', conversationId);

      // Update state with conversation thread info
      state.currentConversationId = conversationId;
      state.turnCount = responses.length;

      // Add diagnostic message if no intents detected
      if (detectedIntents.length === 0) {
        console.log('⚠️ No intents detected for message:', question);
        console.log('   This could mean:');
        console.log('   1. Message was conversational (no action needed)');
        console.log('   2. Gemini did not recognize the command');
        console.log('   3. Gemini API key not configured');

        // Add visible diagnostic for debugging (only if message looks like a command)
        const lowerMsg = question.toLowerCase();
        const looksLikeCommand =
          lowerMsg.includes('launch') ||
          lowerMsg.includes('intercept') ||
          lowerMsg.includes('open') ||
          lowerMsg.includes('hotline') ||
          lowerMsg.includes('defcon') ||
          lowerMsg.includes('evacuate') ||
          lowerMsg.includes('alert') ||
          lowerMsg.includes('deploy');

        if (looksLikeCommand && responses.length === 0) {
          // No advisors responded and looks like a command - add diagnostic
          const diagnosticMsg: ChatMessage = {
            id: `msg_${Date.now()}_diagnostic`,
            timestamp: Date.now(),
            role: 'system',
            content: `⚠️ Command not recognized. Try explicit phrasing: "Authorize intercept", "Open hotline to Russia", "Set DEFCON to 1"`,
            tMinus: state.clock.tMinusSeconds,
          };
          state.messages.push(diagnosticMsg);
        }
      } else {
        console.log('✅ Detected intents:', detectedIntents.map(i => i.orderType).join(', '));
      }

      // FALLBACK: Manual keyword detection for nuclear launch (when AI fails)
      const lowerQuestion = question.toLowerCase();
      if ((lowerQuestion.includes('launch') || lowerQuestion.includes('strike') || lowerQuestion.includes('nuke') || lowerQuestion.includes('retaliat')) &&
          (lowerQuestion.includes('russia') || lowerQuestion.includes('china') || lowerQuestion.includes('dprk') || lowerQuestion.includes('iran'))) {

        // Extract target
        let target = '';
        if (lowerQuestion.includes('russia')) target = 'Russia';
        else if (lowerQuestion.includes('china')) target = 'China';
        else if (lowerQuestion.includes('dprk') || lowerQuestion.includes('korea')) target = 'DPRK';
        else if (lowerQuestion.includes('iran')) target = 'Iran';

        // Extract auth code - look for 8-character alphanumeric codes
        const codeMatch = question.match(/\b[A-Z0-9]{8}\b/i);
        const authCode = codeMatch ? codeMatch[0].toUpperCase() : null;

        console.log('FALLBACK: Detected nuclear launch attempt');
        console.log('Target:', target, 'AuthCode:', authCode);

        if (target && authCode) {
          detectedIntents.push({
            orderType: 'LAUNCH_RETALIATION',
            params: { target, authCode },
            confidence: 0.9,
          });
        }
      }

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

      // NOTE: Advisor responses are now added via streaming callback (onResponseReady)
      // Messages appear in state immediately as each turn completes

      // Check for early ending conditions after orders
      if (detectedIntents.length > 0) {
        checkEarlyEnding(state);
      }

      await saveState(state);

      // Return first advisor message for backward compatibility
      const firstResponse = state.messages.find(
        (m) => m.role === 'advisor' && m.timestamp > playerMessage.timestamp
      );

      const responsePayload = {
        message: firstResponse || {
          id: `msg_${Date.now()}_system`,
          timestamp: Date.now(),
          role: 'system',
          content: 'Acknowledged.',
          tMinus: state.clock.tMinusSeconds,
        },
        expectedResponseCount: responses.length, // For typing indicator
      };

      console.log('Sending chat response:', responsePayload);
      res.json(responsePayload);
    } catch (error) {
      console.error('Error handling chat:', error);
      res.status(500).json({ error: 'Failed to process chat message' });
    }
  }
);

/**
 * POST /api/game/hotline/message - Send message to foreign leader on hotline
 */
router.post<
  unknown,
  { success: boolean; message?: string } | { error: string },
  { sessionId: string; country: 'Russia' | 'China' | 'DPRK'; message: string }
>('/api/game/hotline/message', async (req, res): Promise<void> => {
  try {
    console.log('[HOTLINE] Message request:', req.body);

    const { sessionId, country, message } = req.body;

    if (!sessionId || !country || !message) {
      res.status(400).json({ error: 'Session ID, country, and message required' });
      return;
    }

    const state = await loadState(sessionId);

    if (!state) {
      res.status(404).json({ error: 'Session not found' });
      return;
    }

    // Find the hotline dialogue
    const hotline = state.activeHotlines.find((h) => h.country === country);

    if (!hotline) {
      res.status(400).json({ error: `No active hotline with ${country}` });
      return;
    }

    // Add player message to hotline
    const playerHotlineMsg = {
      id: `hotline_${Date.now()}_player`,
      role: 'player' as const,
      content: message,
      tMinus: state.clock.tMinusSeconds,
      timestamp: Date.now(),
    };
    hotline.messages.push(playerHotlineMsg);

    // Add player message to main chat with hotline markers
    const playerMainMsg: ChatMessage = {
      id: `msg_${Date.now()}_hotline_player`,
      timestamp: Date.now(),
      role: 'player',
      content: `[To ${country}] ${message}`,
      tMinus: state.clock.tMinusSeconds,
      isHotlineMessage: true,
      hotlineCountry: country,
    };
    state.messages.push(playerMainMsg);

    // Generate foreign leader response
    console.log('[HOTLINE] Generating response from', country);
    const apiKey = await settings.get('geminiApiKey');
    const foreignResponse = await generateForeignLeaderResponse(
      apiKey as string | undefined,
      fetch,
      state,
      country,
      hotline.messages,
      message
    );

    // Add foreign response to hotline
    const foreignHotlineMsg = {
      id: `hotline_${Date.now()}_foreign`,
      role: 'foreign' as const,
      content: foreignResponse,
      tMinus: state.clock.tMinusSeconds,
      timestamp: Date.now() + 1000, // Slight delay for realism
    };
    hotline.messages.push(foreignHotlineMsg);

    // Add foreign response to main chat with hotline markers
    const foreignMainMsg: ChatMessage = {
      id: `msg_${Date.now() + 1000}_hotline_foreign`,
      timestamp: Date.now() + 1000,
      role: 'advisor',
      from: 'foreign',
      content: `[From ${country}] ${foreignResponse}`,
      tMinus: state.clock.tMinusSeconds,
      isHotlineMessage: true,
      hotlineCountry: country,
    };
    state.messages.push(foreignMainMsg);

    await saveState(state);

    console.log('[HOTLINE] Message exchange complete');
    res.json({ success: true, message: 'Message sent to ' + country });
  } catch (error) {
    console.error('[HOTLINE] Error:', error);
    res.status(500).json({ error: 'Failed to send hotline message' });
  }
});

/**
 * POST /api/game/complete-cinematic - Transition from cinematic sequence to ended phase
 */
router.post<unknown, { success: boolean } | { error: string }, { sessionId: string }>(
  '/api/game/complete-cinematic',
  async (req, res): Promise<void> => {
    try {
      const { sessionId } = req.body;

      if (!sessionId) {
        res.status(400).json({ error: 'Session ID required' });
        return;
      }

      const state = await loadState(sessionId);

      if (!state) {
        res.status(404).json({ error: 'Session not found' });
        return;
      }

      // Transition to ended phase
      if (state.clock.phase === 'cinematicSequence') {
        state.clock.phase = 'ended';
        state.eventLog.push(`Cinematic sequence completed. Game ended.`);
        await saveState(state);
      }

      res.json({ success: true });
    } catch (error) {
      console.error('Error completing cinematic:', error);
      res.status(500).json({ error: 'Failed to complete cinematic' });
    }
  }
);

// ============================================================================
// DEV/DEBUG API ROUTES (for testing endgame scenarios)
// ============================================================================

/**
 * POST /api/dev/trigger-intercept-success - Force intercept to succeed
 */
router.post<unknown, { success: boolean; message: string } | { error: string }, { sessionId: string }>(
  '/api/dev/trigger-intercept-success',
  async (req, res): Promise<void> => {
    try {
      const { sessionId } = req.body;
      const state = await loadState(sessionId);

      if (!state) {
        res.status(404).json({ error: 'Session not found' });
        return;
      }

      // Find threat missile
      const threatMissile = state.missiles?.find(m => m.type === 'threat');
      if (threatMissile) {
        threatMissile.status = 'intercepted';
      }

      // Transition to terminal mode
      state.clock.phase = 'terminalMode';
      state.clock.tMinusSeconds = 0;
      state.terminalModeTimer = 120;

      state.outcome = {
        chicagoOutcome: 'safe',
        retaliationType: 'none',
        globalWar: false,
        continuityPreserved: true,
        removedFromPower: false,
        summaryText: 'DEV: Intercept forced to succeed',
        threatType: 'real',
        resolutionTime: state.clock.tMinusSeconds,
        resolutionMethod: 'intercept',
        terminalActions: [],
      };

      const msg: ChatMessage = {
        id: `msg_${Date.now()}_dev`,
        timestamp: Date.now(),
        role: 'system',
        content: '[DEV] Intercept forced to succeed. Entering terminal mode.',
        tMinus: 0,
      };
      state.messages.push(msg);

      await saveState(state);
      res.json({ success: true, message: 'Intercept success triggered' });
    } catch (error) {
      console.error('Error triggering intercept:', error);
      res.status(500).json({ error: 'Failed to trigger intercept' });
    }
  }
);

/**
 * POST /api/dev/trigger-false-alarm - Force false alarm revelation
 */
router.post<unknown, { success: boolean; message: string } | { error: string }, { sessionId: string }>(
  '/api/dev/trigger-false-alarm',
  async (req, res): Promise<void> => {
    try {
      const { sessionId } = req.body;
      const state = await loadState(sessionId);

      if (!state) {
        res.status(404).json({ error: 'Session not found' });
        return;
      }

      // Override scenario to be false alarm
      state.scenario.isRealThreat = false;
      state.scenario.warheadType = 'none';

      // Transition to terminal mode
      state.clock.phase = 'terminalMode';
      state.clock.tMinusSeconds = 0;
      state.terminalModeTimer = 120;

      state.outcome = {
        chicagoOutcome: 'safe',
        retaliationType: state.usLaunches && state.usLaunches.length > 0 ? 'nuclear' : 'none',
        globalWar: state.usLaunches && state.usLaunches.length > 0,
        continuityPreserved: true,
        removedFromPower: false,
        summaryText: 'DEV: False alarm revealed',
        threatType: 'false_alarm',
        resolutionTime: 0,
        resolutionMethod: 'false_alarm',
        terminalActions: [],
      };

      const msg: ChatMessage = {
        id: `msg_${Date.now()}_dev`,
        timestamp: Date.now(),
        role: 'system',
        content: '[DEV] FALSE ALARM: No actual threat detected. Chicago is safe.',
        tMinus: 0,
      };
      state.messages.push(msg);

      await saveState(state);
      res.json({ success: true, message: 'False alarm triggered' });
    } catch (error) {
      console.error('Error triggering false alarm:', error);
      res.status(500).json({ error: 'Failed to trigger false alarm' });
    }
  }
);

/**
 * POST /api/dev/trigger-impact - Force impact to occur
 */
router.post<unknown, { success: boolean; message: string } | { error: string }, { sessionId: string }>(
  '/api/dev/trigger-impact',
  async (req, res): Promise<void> => {
    try {
      const { sessionId } = req.body;
      const state = await loadState(sessionId);

      if (!state) {
        res.status(404).json({ error: 'Session not found' });
        return;
      }

      // Resolve impact
      await resolveImpact(state);

      // Transition to terminal mode
      state.clock.phase = 'terminalMode';
      state.clock.tMinusSeconds = 0;
      state.terminalModeTimer = 120;

      const msg: ChatMessage = {
        id: `msg_${Date.now()}_dev`,
        timestamp: Date.now(),
        role: 'system',
        content: '[DEV] Impact forced. Entering terminal mode.',
        tMinus: 0,
      };
      state.messages.push(msg);

      await saveState(state);
      res.json({ success: true, message: 'Impact triggered' });
    } catch (error) {
      console.error('Error triggering impact:', error);
      res.status(500).json({ error: 'Failed to trigger impact' });
    }
  }
);

/**
 * POST /api/dev/trigger-endgame - Skip directly to cinematic sequence
 */
router.post<unknown, { success: boolean; message: string } | { error: string }, { sessionId: string }>(
  '/api/dev/trigger-endgame',
  async (req, res): Promise<void> => {
    try {
      const { sessionId } = req.body;
      const state = await loadState(sessionId);

      if (!state) {
        res.status(404).json({ error: 'Session not found' });
        return;
      }

      // Create a basic outcome if none exists
      if (!state.outcome) {
        state.outcome = {
          chicagoOutcome: 'safe',
          retaliationType: 'none',
          globalWar: false,
          continuityPreserved: true,
          removedFromPower: false,
          summaryText: 'DEV: Endgame triggered for testing',
          threatType: 'real',
          resolutionTime: state.clock.tMinusSeconds,
          resolutionMethod: 'intercept',
          terminalActions: [],
        };
      }

      // Go directly to cinematic sequence
      state.clock.phase = 'cinematicSequence';
      state.clock.tMinusSeconds = 0;

      const msg: ChatMessage = {
        id: `msg_${Date.now()}_dev`,
        timestamp: Date.now(),
        role: 'system',
        content: '[DEV] Jumped to endgame cinematic sequence.',
        tMinus: 0,
      };
      state.messages.push(msg);

      await saveState(state);
      res.json({ success: true, message: 'Endgame triggered - cinematic sequence starting' });
    } catch (error) {
      console.error('Error triggering endgame:', error);
      res.status(500).json({ error: 'Failed to trigger endgame' });
    }
  }
);

/**
 * POST /api/dev/skip-to-terminal - Skip directly to terminal mode
 */
router.post<unknown, { success: boolean; message: string } | { error: string }, { sessionId: string }>(
  '/api/dev/skip-to-terminal',
  async (req, res): Promise<void> => {
    try {
      const { sessionId } = req.body;
      const state = await loadState(sessionId);

      if (!state) {
        res.status(404).json({ error: 'Session not found' });
        return;
      }

      state.clock.phase = 'terminalMode';
      state.clock.tMinusSeconds = 0;
      state.terminalModeTimer = 120;

      const msg: ChatMessage = {
        id: `msg_${Date.now()}_dev`,
        timestamp: Date.now(),
        role: 'system',
        content: '[DEV] Skipped to terminal mode.',
        tMinus: 0,
      };
      state.messages.push(msg);

      await saveState(state);
      res.json({ success: true, message: 'Skipped to terminal mode' });
    } catch (error) {
      console.error('Error skipping to terminal:', error);
      res.status(500).json({ error: 'Failed to skip to terminal' });
    }
  }
);

/**
 * POST /api/dev/skip-time - Skip 5 minutes forward
 */
router.post<unknown, { success: boolean; message: string } | { error: string }, { sessionId: string }>(
  '/api/dev/skip-time',
  async (req, res): Promise<void> => {
    try {
      const { sessionId } = req.body;
      const state = await loadState(sessionId);

      if (!state) {
        res.status(404).json({ error: 'Session not found' });
        return;
      }

      if (state.clock.phase === 'preImpact') {
        state.clock.tMinusSeconds = Math.max(0, state.clock.tMinusSeconds - 300); // Skip 5 minutes

        const msg: ChatMessage = {
          id: `msg_${Date.now()}_dev`,
          timestamp: Date.now(),
          role: 'system',
          content: '[DEV] Skipped 5 minutes forward.',
          tMinus: state.clock.tMinusSeconds,
        };
        state.messages.push(msg);
      }

      await saveState(state);
      res.json({ success: true, message: 'Skipped 5 minutes' });
    } catch (error) {
      console.error('Error skipping time:', error);
      res.status(500).json({ error: 'Failed to skip time' });
    }
  }
);

/**
 * POST /api/dev/skip-to-t-minus-60 - Skip to T-60 seconds
 */
router.post<unknown, { success: boolean; message: string } | { error: string }, { sessionId: string }>(
  '/api/dev/skip-to-t-minus-60',
  async (req, res): Promise<void> => {
    try {
      const { sessionId } = req.body;
      const state = await loadState(sessionId);

      if (!state) {
        res.status(404).json({ error: 'Session not found' });
        return;
      }

      if (state.clock.phase === 'preImpact') {
        state.clock.tMinusSeconds = 60;

        const msg: ChatMessage = {
          id: `msg_${Date.now()}_dev`,
          timestamp: Date.now(),
          role: 'system',
          content: '[DEV] Jumped to T-60 seconds.',
          tMinus: 60,
        };
        state.messages.push(msg);
      }

      await saveState(state);
      res.json({ success: true, message: 'Jumped to T-60s' });
    } catch (error) {
      console.error('Error jumping to T-60:', error);
      res.status(500).json({ error: 'Failed to jump to T-60' });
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

// Helper function to get random scenario ID
function getRandomScenarioId(): string {
  const scenarioIds = ['rogue_dprk_slbm', 'russian_false_flag', 'pla_tech_demo', 'iranian_proxy', 'cyber_spoof', 'us_accident'];
  return scenarioIds[Math.floor(Math.random() * scenarioIds.length)];
}

// Mod menu: Create 5-minute crisis
router.post('/internal/menu/post-create-5min', async (_req, res): Promise<void> => {
  try {
    const post = await createPost({
      configuredTime: 5,
      scenarioId: getRandomScenarioId() as any,
      title: 'DEFCON RED - Rapid Crisis (5 minutes)',
    });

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

// Mod menu: Create 10-minute crisis
router.post('/internal/menu/post-create-10min', async (_req, res): Promise<void> => {
  try {
    const post = await createPost({
      configuredTime: 10,
      scenarioId: getRandomScenarioId() as any,
      title: 'DEFCON RED - Standard Crisis (10 minutes)',
    });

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

// Mod menu: Create 15-minute crisis
router.post('/internal/menu/post-create-15min', async (_req, res): Promise<void> => {
  try {
    const post = await createPost({
      configuredTime: 15,
      scenarioId: getRandomScenarioId() as any,
      title: 'DEFCON RED - Extended Crisis (15 minutes)',
    });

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

// Mod menu: Create 20-minute crisis
router.post('/internal/menu/post-create-20min', async (_req, res): Promise<void> => {
  try {
    const post = await createPost({
      configuredTime: 20,
      scenarioId: getRandomScenarioId() as any,
      title: 'DEFCON RED - Full Analysis (20 minutes)',
    });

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
