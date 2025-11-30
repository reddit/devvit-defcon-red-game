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
import { createSession, loadState, saveState, sanitizeStateForClient, getUserGenderPreference, setUserGenderPreference } from './game/state';
import { advanceTick, shouldAutoTick } from './game/tick';
import { applyOrder } from './game/orders';
import { checkEarlyEnding, resolveImpact, enhanceOutcomeWithStats } from './game/outcomes';
import { generateAdvisorResponse, generateMultiAdvisorResponse, generateSequentialResponses, initGemini } from './ai/gemini';
import { generateForeignLeaderResponse } from './ai/foreignLeader';
import { parseCommand } from './game/commandParser';
import { generateCinematicImages } from './ai/imageGeneration';
import { getGeminiApiKey } from './ai/gemini';
import { getSalutation } from './utils/salutation';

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

      // Load user's gender preference from Redis
      const { userId } = context;
      if (userId) {
        const genderPreference = await getUserGenderPreference(userId);
        state.genderPreference = genderPreference;
        await saveState(state); // Persist the preference in game state
      }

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

      // If SET_GENDER order was successful, save preference to Redis
      if (order.orderType === 'SET_GENDER' && result.success) {
        const { userId } = context;
        if (userId && state.genderPreference) {
          await setUserGenderPreference(userId, state.genderPreference);
        }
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

      // Track player message for end stats
      if (!state.playerMessages) {
        state.playerMessages = [];
      }
      state.playerMessages.push(question);

      // FAST PATH: Try command parser first (deterministic, no AI needed)
      const parsedCommand = parseCommand(question);
      if (parsedCommand.matched && parsedCommand.order) {
        console.log('✅ COMMAND PARSER: Matched command:', parsedCommand.order.orderType);

        // Execute the order immediately
        const result = applyOrder(state, parsedCommand.order);

        // Add feedback message only on failure
        // (Successful orders post their own detailed messages in the order handlers)
        let feedbackMsg: ChatMessage | undefined;
        if (!result.success) {
          feedbackMsg = {
            id: `msg_${Date.now()}_system_cmd`,
            timestamp: Date.now(),
            role: 'system',
            content: `✗ ${result.message || 'Command failed.'}`,
            tMinus: state.clock.tMinusSeconds,
          };
          state.messages.push(feedbackMsg);
        }

        // Check for early ending conditions
        checkEarlyEnding(state);

        await saveState(state);

        // Return immediately - no AI call needed
        res.json({
          message: feedbackMsg || {
            id: `msg_${Date.now()}_system_ack`,
            timestamp: Date.now(),
            role: 'system',
            content: 'Command acknowledged.',
            tMinus: state.clock.tMinusSeconds,
          },
          expectedResponseCount: 0,
        });
        return;
      }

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

/**
 * POST /api/game/share - Post game results as a Reddit comment
 */
router.post<unknown, { success: boolean; commentId?: string } | { error: string }, { comment: string }>(
  '/api/game/share',
  async (req, res): Promise<void> => {
    try {
      const { comment } = req.body;
      const { postId } = context;

      if (!comment) {
        res.status(400).json({ error: 'Comment text required' });
        return;
      }

      if (!postId) {
        res.status(400).json({ error: 'No post context available' });
        return;
      }

      console.log('[SHARE] Posting comment to post:', postId);

      // Submit the comment to the current post
      const commentResponse = await reddit.submitComment({
        id: postId,
        text: comment,
      });

      console.log('[SHARE] Comment posted successfully:', commentResponse.id);

      res.json({ success: true, commentId: commentResponse.id });
    } catch (error) {
      console.error('[SHARE] Error posting comment:', error);
      res.status(500).json({ error: 'Failed to post comment' });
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

      // Add player stats to outcome
      await enhanceOutcomeWithStats(state);
      await saveState(state); // Save again with stats

      // Start image generation asynchronously (same as tick.ts does)
      const apiKey = getGeminiApiKey();
      if (apiKey && state.outcome) {
        console.log('[DEV ENDGAME] Starting cinematic image generation...');
        generateCinematicImages(apiKey, fetch, state.outcome)
          .then(async (images) => {
            const successCount = Object.values(images).filter(Boolean).length;
            console.log('[DEV ENDGAME] Image generation complete:', successCount, 'images');

            // Reload state (it may have changed) and update with images
            const currentState = await loadState(sessionId);
            if (currentState?.outcome) {
              currentState.outcome.cinematicImages = {
                next_day: images.next_day || undefined,
                one_week: images.one_week || undefined,
                one_month: images.one_month || undefined,
                one_year: images.one_year || undefined,
                five_years: images.five_years || undefined,
              };
              await saveState(currentState);
              console.log('[DEV ENDGAME] State saved with images');
            }
          })
          .catch((error) => {
            console.error('[DEV ENDGAME] Image generation failed:', error);
          });
      } else {
        console.log('[DEV ENDGAME] Skipping image generation - no API key or outcome');
      }

      res.json({ success: true, message: 'Endgame triggered - cinematic sequence starting, image generation initiated' });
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
        const skipSeconds = 300; // 5 minutes
        state.clock.tMinusSeconds = Math.max(0, state.clock.tMinusSeconds - skipSeconds);
        state.clock.lastTickAt = Date.now();

        // Update all missiles to match the new timing
        const threatMissile = state.missiles?.find(m => m.type === 'threat' && m.status === 'inFlight');
        if (threatMissile) {
          threatMissile.timeToImpact = state.clock.tMinusSeconds;
          // Recalculate launchedAt based on new timing
          const elapsedFlightSeconds = threatMissile.totalFlightTime - threatMissile.timeToImpact;
          threatMissile.launchedAt = Date.now() - (elapsedFlightSeconds * 1000);

          // Recalculate intercept zones
          if (state.usPosture.interceptBases) {
            const { calculateInterceptZones } = await import('./game/interceptGeometry');
            state.usPosture.interceptZones = calculateInterceptZones(
              state.usPosture.interceptBases,
              threatMissile,
              Date.now()
            );
          }
        }

        // Update legacy threatTracks
        if (state.threatTracks.length > 0) {
          state.threatTracks[0].etaToImpactSeconds = state.clock.tMinusSeconds;
        }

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
        state.clock.lastTickAt = Date.now();

        // Update all missiles to match the new timing
        const threatMissile = state.missiles?.find(m => m.type === 'threat' && m.status === 'inFlight');
        if (threatMissile) {
          threatMissile.timeToImpact = 60;
          // Recalculate launchedAt based on new timing
          const elapsedFlightSeconds = threatMissile.totalFlightTime - 60;
          threatMissile.launchedAt = Date.now() - (elapsedFlightSeconds * 1000);

          // Recalculate intercept zones
          if (state.usPosture.interceptBases) {
            const { calculateInterceptZones } = await import('./game/interceptGeometry');
            state.usPosture.interceptZones = calculateInterceptZones(
              state.usPosture.interceptBases,
              threatMissile,
              Date.now()
            );
          }
        }

        // Update legacy threatTracks
        if (state.threatTracks.length > 0) {
          state.threatTracks[0].etaToImpactSeconds = 60;
        }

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

/**
 * POST /api/dev/skip-to-gbi-entry - Skip to 2 seconds before missile enters GBI range (5% flight progress)
 */
router.post<unknown, { success: boolean; message: string } | { error: string }, { sessionId: string }>(
  '/api/dev/skip-to-gbi-entry',
  async (req, res): Promise<void> => {
    try {
      const { sessionId } = req.body;
      const state = await loadState(sessionId);

      if (!state) {
        res.status(404).json({ error: 'Session not found' });
        return;
      }

      // Find threat missile
      const threatMissile = state.missiles?.find(m => m.type === 'threat' && m.status === 'inFlight');
      if (!threatMissile) {
        res.status(400).json({ error: 'No active threat missile found' });
        return;
      }

      if (state.clock.phase !== 'preImpact') {
        res.status(400).json({ error: 'Game not in preImpact phase' });
        return;
      }

      // GBI entry is at 5% flight progress
      // To be 2 seconds before entry: remaining time = 0.95 * totalFlightTime + 2
      const newTimeRemaining = Math.round(0.95 * threatMissile.totalFlightTime + 2);

      // Calculate elapsed flight time (2 seconds before 5%)
      const elapsedFlightSeconds = threatMissile.totalFlightTime - newTimeRemaining;

      // Update launchedAt so intercept geometry calculations work correctly
      // progress = (Date.now() - launchedAt) / 1000 / totalFlightTime
      // So: launchedAt = Date.now() - (elapsedFlightSeconds * 1000)
      threatMissile.launchedAt = Date.now() - (elapsedFlightSeconds * 1000);

      // Update clock and missile
      state.clock.tMinusSeconds = newTimeRemaining;
      state.clock.lastTickAt = Date.now();
      threatMissile.timeToImpact = newTimeRemaining;

      // Also update threatTracks for legacy compatibility
      if (state.threatTracks.length > 0) {
        state.threatTracks[0].etaToImpactSeconds = newTimeRemaining;
      }

      // Recalculate intercept zones immediately with the new timing
      if (state.usPosture.interceptBases) {
        const { calculateInterceptZones } = await import('./game/interceptGeometry');
        state.usPosture.interceptZones = calculateInterceptZones(
          state.usPosture.interceptBases,
          threatMissile,
          Date.now()
        );
      }

      const progress = ((elapsedFlightSeconds / threatMissile.totalFlightTime) * 100).toFixed(1);
      const msg: ChatMessage = {
        id: `msg_${Date.now()}_dev`,
        timestamp: Date.now(),
        role: 'system',
        content: `[DEV] Jumped to 2s before GBI entry (T-${newTimeRemaining}s, ${progress}% flight progress). GBI window opens at 5%.`,
        tMinus: newTimeRemaining,
      };
      state.messages.push(msg);

      await saveState(state);
      res.json({ success: true, message: `Jumped to T-${newTimeRemaining}s (2s before GBI entry)` });
    } catch (error) {
      console.error('Error skipping to GBI entry:', error);
      res.status(500).json({ error: 'Failed to skip to GBI entry' });
    }
  }
);

/**
 * POST /api/dev/skip-to-gbi-exit - Skip to 2 seconds before missile leaves GBI range (90% flight progress)
 */
router.post<unknown, { success: boolean; message: string } | { error: string }, { sessionId: string }>(
  '/api/dev/skip-to-gbi-exit',
  async (req, res): Promise<void> => {
    try {
      const { sessionId } = req.body;
      const state = await loadState(sessionId);

      if (!state) {
        res.status(404).json({ error: 'Session not found' });
        return;
      }

      // Find threat missile
      const threatMissile = state.missiles?.find(m => m.type === 'threat' && m.status === 'inFlight');
      if (!threatMissile) {
        res.status(400).json({ error: 'No active threat missile found' });
        return;
      }

      if (state.clock.phase !== 'preImpact') {
        res.status(400).json({ error: 'Game not in preImpact phase' });
        return;
      }

      // GBI exit is at 90% flight progress
      // To be 2 seconds before exit: remaining time = 0.10 * totalFlightTime + 2
      const newTimeRemaining = Math.round(0.10 * threatMissile.totalFlightTime + 2);

      // Calculate elapsed flight time (2 seconds before 90%)
      const elapsedFlightSeconds = threatMissile.totalFlightTime - newTimeRemaining;

      // Update launchedAt so intercept geometry calculations work correctly
      // progress = (Date.now() - launchedAt) / 1000 / totalFlightTime
      // So: launchedAt = Date.now() - (elapsedFlightSeconds * 1000)
      threatMissile.launchedAt = Date.now() - (elapsedFlightSeconds * 1000);

      // Update clock and missile
      state.clock.tMinusSeconds = newTimeRemaining;
      state.clock.lastTickAt = Date.now();
      threatMissile.timeToImpact = newTimeRemaining;

      // Also update threatTracks for legacy compatibility
      if (state.threatTracks.length > 0) {
        state.threatTracks[0].etaToImpactSeconds = newTimeRemaining;
      }

      // Recalculate intercept zones immediately with the new timing
      if (state.usPosture.interceptBases) {
        const { calculateInterceptZones } = await import('./game/interceptGeometry');
        state.usPosture.interceptZones = calculateInterceptZones(
          state.usPosture.interceptBases,
          threatMissile,
          Date.now()
        );
      }

      const progress = ((elapsedFlightSeconds / threatMissile.totalFlightTime) * 100).toFixed(1);
      const msg: ChatMessage = {
        id: `msg_${Date.now()}_dev`,
        timestamp: Date.now(),
        role: 'system',
        content: `[DEV] Jumped to 2s before GBI exit (T-${newTimeRemaining}s, ${progress}% flight progress). GBI window closes at 90%.`,
        tMinus: newTimeRemaining,
      };
      state.messages.push(msg);

      await saveState(state);
      res.json({ success: true, message: `Jumped to T-${newTimeRemaining}s (2s before GBI exit)` });
    } catch (error) {
      console.error('Error skipping to GBI exit:', error);
      res.status(500).json({ error: 'Failed to skip to GBI exit' });
    }
  }
);

/**
 * POST /api/dev/fast-forward - Skip forward in time (30s, 1min, or 5min)
 */
router.post<unknown, { success: boolean; message: string; newTMinus: number; skippedEvents: number } | { error: string }, { sessionId: string; skipSeconds: number }>(
  '/api/dev/fast-forward',
  async (req, res): Promise<void> => {
    try {
      const { sessionId, skipSeconds } = req.body;

      // Validate skipSeconds
      if (![30, 60, 300].includes(skipSeconds)) {
        res.status(400).json({ error: 'skipSeconds must be 30, 60, or 300' });
        return;
      }

      const state = await loadState(sessionId);

      if (!state) {
        res.status(404).json({ error: 'Session not found' });
        return;
      }

      // Only allow fast-forward during preImpact phase
      if (state.clock.phase !== 'preImpact') {
        res.status(400).json({ error: 'Fast-forward only available during preImpact phase' });
        return;
      }

      const currentTMinus = state.clock.tMinusSeconds;
      const targetTMinus = Math.max(1, currentTMinus - skipSeconds); // Don't go below T-1
      const actualSkip = currentTMinus - targetTMinus;

      console.log(`[FAST-FORWARD] Skipping ${actualSkip}s from T-${currentTMinus} to T-${targetTMinus}`);

      // Find scenario events in the skipped range
      let skippedEvents = 0;
      if (state.scenario?.events && Array.isArray(state.scenario.events)) {
        const eventsInRange = state.scenario.events.filter(
          (event) => event.atTMinus <= currentTMinus && event.atTMinus >= targetTMinus
        );

        console.log(`[FAST-FORWARD] Found ${eventsInRange.length} events in range`);

        // Fire events in chronological order (highest T-minus first)
        eventsInRange.sort((a, b) => b.atTMinus - a.atTMinus);

        for (const event of eventsInRange) {
          // Add to event log
          const logEntry = `T-${event.atTMinus}s: ${event.description}`;
          if (!state.eventLog.includes(logEntry)) {
            state.eventLog.push(logEntry);
          }

          // Fire advisor comment if specified
          if (event.triggerAdvisorComment) {
            const advisorId = event.triggerAdvisorComment;
            const advisor = state.advisors[advisorId];
            const sir = getSalutation(state.genderPreference, false);
            const mrPresident = getSalutation(state.genderPreference, true);

            let comment = '';
            if (advisorId === 'walker') {
              comment = `${sir}, ${event.description}. This is significant.`;
            } else if (advisorId === 'baerington') {
              comment = `${mrPresident}, I need to inform you: ${event.description}. We should consider our options carefully.`;
            } else if (advisorId === 'brady') {
              comment = `${sir}, ${event.description}. This changes the tactical picture.`;
            } else if (advisorId === 'secdef') {
              comment = `${mrPresident}, ${event.description}. We need to ensure continuity protocols are ready.`;
            } else if (advisorId === 'park') {
              comment = `${sir}, ${event.description}. This affects our attribution analysis.`;
            } else if (advisorId === 'counsel') {
              comment = `${mrPresident}, ${event.description}. I need to brief you on the legal implications.`;
            } else if (advisorId === 'fema') {
              comment = `${sir}, ${event.description}. We need to consider civilian safety protocols.`;
            } else if (advisorId === 'foreign') {
              comment = `${mrPresident}, ${event.description}. This could impact international response.`;
            } else {
              comment = `${mrPresident}, ${event.description}.`;
            }

            // Check for duplicates
            const isDuplicate = state.messages.some(
              (m) => m.role === 'advisor' && m.from === advisorId && m.content === comment
            );

            if (!isDuplicate) {
              const message: ChatMessage = {
                id: `msg_${Date.now()}_ff_${advisorId}_${skippedEvents}`,
                timestamp: Date.now(),
                role: 'advisor',
                from: advisorId,
                content: comment,
                tMinus: event.atTMinus,
              };
              state.messages.push(message);

              // Update last proactive briefing
              if (state.lastProactiveBriefing) {
                state.lastProactiveBriefing[advisorId] = event.atTMinus;
              }

              skippedEvents++;
            }
          }
        }
      }

      // Update clock
      state.clock.tMinusSeconds = targetTMinus;
      state.clock.lastTickAt = Date.now();

      // Update all missiles to match the new timing
      const threatMissile = state.missiles?.find(m => m.type === 'threat' && m.status === 'inFlight');
      if (threatMissile) {
        threatMissile.timeToImpact = targetTMinus;
        // Recalculate launchedAt based on new timing
        const elapsedFlightSeconds = threatMissile.totalFlightTime - threatMissile.timeToImpact;
        threatMissile.launchedAt = Date.now() - (elapsedFlightSeconds * 1000);

        // Recalculate intercept zones
        if (state.usPosture.interceptBases) {
          const { calculateInterceptZones } = await import('./game/interceptGeometry');
          state.usPosture.interceptZones = calculateInterceptZones(
            state.usPosture.interceptBases,
            threatMissile,
            Date.now()
          );

          // Check if we should fire intercept recommendation
          const primaryTrack = state.threatTracks[0];
          if (primaryTrack && primaryTrack.interceptStatus === 'none') {
            const interceptZones = state.usPosture.interceptZones || [];
            const interceptBases = state.usPosture.interceptBases || [];

            for (const zone of interceptZones) {
              if (zone.canIntercept) {
                const base = interceptBases.find((b) => b.id === zone.baseId);
                if (base && base.availableInterceptors >= 2) {
                  // Mark as pending
                  primaryTrack.interceptStatus = 'pending';

                  // Fire recommendation
                  const recommendMsg: ChatMessage = {
                    id: `msg_${Date.now()}_intercept_rec_ff`,
                    timestamp: Date.now(),
                    role: 'advisor',
                    from: 'brady',
                    content: `${getSalutation(state.genderPreference, true)}, the threat has entered our intercept window. ${base.name} is tracking and ready to engage. I STRONGLY recommend you authorize GBI launch immediately - we have a narrow window here. This is what the system was built for. Say "/intercept" to authorize.`,
                    tMinus: targetTMinus,
                  };
                  state.messages.push(recommendMsg);
                  break;
                }
              }
            }
          }
        }
      }

      // Update intercept missiles to match the new timing
      if (state.missiles) {
        const interceptMissiles = state.missiles.filter(m => m.type === 'intercept' && m.status === 'inFlight');
        for (const interceptMissile of interceptMissiles) {
          // Subtract the skip time from timeToImpact
          interceptMissile.timeToImpact = Math.max(0, interceptMissile.timeToImpact - actualSkip);

          // Recalculate launchedAt based on new timing
          const elapsedFlightSeconds = interceptMissile.totalFlightTime - interceptMissile.timeToImpact;
          interceptMissile.launchedAt = Date.now() - (elapsedFlightSeconds * 1000);

          console.log(`[FAST-FORWARD] Updated interceptor ${interceptMissile.id}: timeToImpact = ${interceptMissile.timeToImpact}s`);
        }
      }

      // Update legacy threatTracks
      if (state.threatTracks.length > 0) {
        state.threatTracks[0].etaToImpactSeconds = targetTMinus;
      }

      // Process intercept outcomes if interceptors would have arrived during skip
      if (state.missiles) {
        const interceptMissiles = state.missiles.filter(
          m => m.type === 'intercept' && m.status === 'inFlight'
        );

        console.log(`[FAST-FORWARD] Processing ${interceptMissiles.length} in-flight interceptors`);

        for (const missile of interceptMissiles) {
          // Check if this intercept would have arrived during the skip
          const wouldHaveArrived = missile.timeToImpact <= 0;

          if (wouldHaveArrived && missile.targetMissileId) {
            console.log(`[FAST-FORWARD] Interceptor ${missile.id} arrived during skip (timeToImpact: ${missile.timeToImpact})`);
            const targetMissile = state.missiles.find(m => m.id === missile.targetMissileId);

            // Check if target was already intercepted
            if (targetMissile && targetMissile.status === 'intercepted') {
              // Target already destroyed - this interceptor is redundant
              missile.interceptResult = 'success';
              missile.status = 'impacted';
            } else {
              // Calculate success/failure (40% per GBI)
              const singleMissileSuccessChance = 0.40;
              const success = Math.random() < singleMissileSuccessChance;

              // Count which interceptor this is
              const interceptorNum = state.missiles.filter(
                m => m.targetMissileId === missile.targetMissileId &&
                     m.type === 'intercept' &&
                     (m.status === 'impacted' || m.status === 'failed' || m.id === missile.id)
              ).length;

              if (success && targetMissile && targetMissile.status === 'inFlight') {
                // Intercept successful
                console.log(`[FAST-FORWARD] GBI #${interceptorNum} SUCCESS - Target neutralized`);
                missile.interceptResult = 'success';
                missile.status = 'impacted';
                targetMissile.status = 'intercepted';

                // Mark all other in-flight intercepts as no longer needed
                state.missiles
                  .filter(m => m.targetMissileId === missile.targetMissileId && m.status === 'inFlight' && m.type === 'intercept')
                  .forEach(m => {
                    m.interceptResult = 'success';
                    m.status = 'impacted';
                  });

                const successMsg: ChatMessage = {
                  id: `msg_${Date.now()}_intercept_success_ff`,
                  timestamp: Date.now(),
                  role: 'advisor',
                  from: 'walker',
                  content: `🎯 INTERCEPT SUCCESS! GBI #${interceptorNum} has destroyed the target. Threat neutralized. Chicago is safe.`,
                  tMinus: targetTMinus,
                };
                state.messages.push(successMsg);
                state.eventLog.push(`T-${targetTMinus}s: Intercept successful`);

                // Transition to terminal mode
                if (state.clock.phase === 'preImpact') {
                  state.clock.phase = 'terminalMode';
                  state.clock.tMinusSeconds = 0;
                  state.terminalModeTimer = 120;

                  // Generate preliminary outcome
                  state.outcome = {
                    chicagoOutcome: 'safe',
                    retaliationType: state.usLaunches && state.usLaunches.length > 0 ? 'nuclear' : 'none',
                    globalWar: false,
                    continuityPreserved: true,
                    removedFromPower: false,
                    summaryText: `Threat successfully intercepted. Chicago safe.`,
                    threatType: 'real',
                    resolutionTime: targetTMinus,
                    resolutionMethod: 'intercept',
                    terminalActions: [],
                  };

                  const terminalMsg: ChatMessage = {
                    id: `msg_${Date.now()}_terminal_mode_ff`,
                    timestamp: Date.now(),
                    role: 'system',
                    content: '⏱️ TERMINAL COMMAND PERIOD: 2 minutes remaining. You may issue final orders before the situation concludes.',
                    tMinus: 0,
                  };
                  state.messages.push(terminalMsg);
                }

                // Update legacy threatTracks
                if (state.threatTracks.length > 0) {
                  state.threatTracks[0].interceptStatus = 'success';
                }
              } else {
                // Intercept failed
                console.log(`[FAST-FORWARD] GBI #${interceptorNum} FAILED - Missed target`);
                missile.interceptResult = 'failure';
                missile.status = 'failed';

                const failMsg: ChatMessage = {
                  id: `msg_${Date.now()}_intercept_miss_${interceptorNum}_ff`,
                  timestamp: Date.now(),
                  role: 'advisor',
                  from: 'walker',
                  content: `❌ GBI #${interceptorNum} missed. Interceptor failed to achieve kill.`,
                  tMinus: targetTMinus,
                };
                state.messages.push(failMsg);

                // Check if all intercepts have now failed
                const remainingIntercepts = state.missiles.filter(
                  m => m.targetMissileId === missile.targetMissileId && m.status === 'inFlight' && m.type === 'intercept'
                );

                if (remainingIntercepts.length === 0) {
                  const allFailedMsg: ChatMessage = {
                    id: `msg_${Date.now()}_intercept_failure_ff`,
                    timestamp: Date.now() + 100,
                    role: 'advisor',
                    from: 'walker',
                    content: '⚠️ ALL INTERCEPTORS EXPENDED. No more GBIs in flight. Target still inbound to Chicago.',
                    tMinus: targetTMinus,
                  };
                  state.messages.push(allFailedMsg);
                  state.eventLog.push(`T-${targetTMinus}s: All intercepts failed`);
                }
              }
            }
          }
        }
      }

      // Apply natural drift proportionally
      for (const advisorId in state.advisors) {
        const advisor = state.advisors[advisorId];
        advisor.stress = Math.min(1, advisor.stress + (0.005 * actualSkip));
      }

      if (state.domesticState) {
        state.domesticState.panic = Math.min(1, state.domesticState.panic + (0.002 * actualSkip));
      }

      if (state.foreignPosture) {
        if (state.foreignPosture.Russia?.hairTrigger !== undefined) {
          state.foreignPosture.Russia.hairTrigger = Math.min(
            1,
            state.foreignPosture.Russia.hairTrigger + (0.01 * actualSkip)
          );
        }
        if (state.foreignPosture.China?.hairTrigger !== undefined) {
          state.foreignPosture.China.hairTrigger = Math.min(
            1,
            state.foreignPosture.China.hairTrigger + (0.008 * actualSkip)
          );
        }
      }

      // Add system message
      const msg: ChatMessage = {
        id: `msg_${Date.now()}_dev`,
        timestamp: Date.now(),
        role: 'system',
        content: `[FAST-FORWARD] Skipped ${actualSkip} seconds.`,
        tMinus: targetTMinus,
      };
      state.messages.push(msg);

      await saveState(state);

      console.log(`[FAST-FORWARD] Complete. Now at T-${targetTMinus}. Fired ${skippedEvents} events.`);

      res.json({
        success: true,
        message: `Skipped ${actualSkip} seconds`,
        newTMinus: targetTMinus,
        skippedEvents,
      });
    } catch (error) {
      console.error('Error fast-forwarding:', error);
      res.status(500).json({ error: 'Failed to fast-forward' });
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

// Mod menu: Create crisis with custom scenario selection
router.post('/internal/menu/post-create-custom', async (req, res): Promise<void> => {
  try {
    // For Devvit, forms are handled through the platform
    // We'll return a form schema for scenario selection
    res.json({
      form: {
        title: 'Create Custom Crisis',
        fields: [
          {
            name: 'scenarioId',
            label: 'Select Scenario',
            type: 'select',
            required: true,
            options: [
              { label: 'Rogue DPRK SLBM Misfire', value: 'rogue_dprk_slbm' },
              { label: 'Russian False Flag Operation', value: 'russian_false_flag' },
              { label: 'PLA Tech Demonstration', value: 'pla_tech_demo' },
              { label: 'Iranian Proxy Attack', value: 'iranian_proxy' },
              { label: 'Cyber Spoof Attack', value: 'cyber_spoof' },
              { label: 'US Accident', value: 'us_accident' },
            ],
          },
          {
            name: 'configuredTime',
            label: 'Time to Impact (minutes)',
            type: 'number',
            required: true,
            defaultValue: 15,
            min: 5,
            max: 30,
          },
        ],
        submit: '/internal/menu/post-create-custom-submit',
      },
    });
  } catch (error) {
    console.error(`Error showing custom form: ${error}`);
    res.status(400).json({
      status: 'error',
      message: 'Failed to show form',
    });
  }
});

// Handle custom crisis form submission
router.post('/internal/menu/post-create-custom-submit', async (req, res): Promise<void> => {
  try {
    const { scenarioId, configuredTime } = req.body;

    const post = await createPost({
      configuredTime: configuredTime || 15,
      scenarioId: scenarioId || getRandomScenarioId(),
      title: `DEFCON RED - ${configuredTime || 15} minute crisis`,
    });

    res.json({
      navigateTo: `https://reddit.com/r/${context.subredditName}/comments/${post.id}`,
    });
  } catch (error) {
    console.error(`Error creating custom post: ${error}`);
    res.status(400).json({
      status: 'error',
      message: 'Failed to create post',
    });
  }
});

// Scheduler: Start daily posts
router.post('/internal/menu/scheduler-start', async (_req, res): Promise<void> => {
  try {
    // Check if scheduler is already running
    const isRunning = await redis.get('scheduler:daily-crisis:enabled');

    if (isRunning === 'true') {
      res.json({
        message: 'Daily scheduler is already running',
      });
      return;
    }

    // Enable the scheduler
    await redis.set('scheduler:daily-crisis:enabled', 'true');

    // Store when it was started
    await redis.set('scheduler:daily-crisis:started-at', Date.now().toString());

    console.log('[SCHEDULER] Daily crisis posts enabled');

    res.json({
      message: 'Daily scheduler started! A new crisis will be posted once per day at midnight UTC.',
    });
  } catch (error) {
    console.error(`Error starting scheduler: ${error}`);
    res.status(400).json({
      status: 'error',
      message: 'Failed to start scheduler',
    });
  }
});

// Scheduler: Stop daily posts
router.post('/internal/menu/scheduler-stop', async (_req, res): Promise<void> => {
  try {
    // Disable the scheduler
    await redis.set('scheduler:daily-crisis:enabled', 'false');

    console.log('[SCHEDULER] Daily crisis posts disabled');

    res.json({
      message: 'Daily scheduler stopped. No more automatic posts will be created.',
    });
  } catch (error) {
    console.error(`Error stopping scheduler: ${error}`);
    res.status(400).json({
      status: 'error',
      message: 'Failed to stop scheduler',
    });
  }
});

// Scheduler: Get status
router.post('/internal/menu/scheduler-status', async (_req, res): Promise<void> => {
  try {
    const isRunning = await redis.get('scheduler:daily-crisis:enabled');
    const startedAt = await redis.get('scheduler:daily-crisis:started-at');
    const lastRun = await redis.get('scheduler:daily-crisis:last-run');
    const lastScenario = await redis.get('scheduler:daily-crisis:last-scenario');
    const lastTime = await redis.get('scheduler:daily-crisis:last-time');

    const status = isRunning === 'true' ? '🟢 RUNNING' : '🔴 STOPPED';

    let message = `**Scheduler Status:** ${status}\n\n`;

    if (isRunning === 'true') {
      message += `Next post: Daily at midnight UTC\n\n`;

      if (startedAt) {
        const started = new Date(parseInt(startedAt));
        message += `Started: ${started.toISOString()}\n`;
      }

      if (lastRun) {
        const lastRunDate = new Date(parseInt(lastRun));
        message += `Last run: ${lastRunDate.toISOString()}\n`;
        if (lastScenario) message += `Last scenario: ${lastScenario}\n`;
        if (lastTime) message += `Last time: ${lastTime} minutes\n`;
      }
    } else {
      message += `The scheduler is currently stopped. Use "Start Daily Scheduler" to enable automatic posts.`;
    }

    res.json({
      message,
    });
  } catch (error) {
    console.error(`Error getting scheduler status: ${error}`);
    res.status(400).json({
      status: 'error',
      message: 'Failed to get scheduler status',
    });
  }
});

// Scheduler job: Daily crisis post
router.post('/internal/scheduler/daily-crisis', async (_req, res): Promise<void> => {
  try {
    // Check if scheduler is enabled
    const isEnabled = await redis.get('scheduler:daily-crisis:enabled');

    if (isEnabled !== 'true') {
      console.log('[SCHEDULER] Job triggered but scheduler is disabled, skipping');
      res.json({ status: 'skipped', message: 'Scheduler is disabled' });
      return;
    }

    // Randomize scenario
    const scenarioId = getRandomScenarioId();

    // Randomize time (5-20 minutes)
    const configuredTime = Math.floor(Math.random() * 16) + 5; // 5 to 20

    console.log(`[SCHEDULER] Creating daily post: scenario=${scenarioId}, time=${configuredTime}min`);

    // Create the post
    const post = await createPost({
      configuredTime,
      scenarioId: scenarioId as any,
      title: `DEFCON RED - ${configuredTime} minute crisis`,
    });

    // Store metadata about this run
    await redis.set('scheduler:daily-crisis:last-run', Date.now().toString());
    await redis.set('scheduler:daily-crisis:last-scenario', scenarioId);
    await redis.set('scheduler:daily-crisis:last-time', configuredTime.toString());

    console.log(`[SCHEDULER] Daily post created: ${post.id}`);

    res.json({
      status: 'success',
      message: `Post created: ${post.id}`,
      postId: post.id,
    });
  } catch (error) {
    console.error(`[SCHEDULER] Error creating daily post: ${error}`);
    res.status(500).json({
      status: 'error',
      message: 'Failed to create daily post',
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
