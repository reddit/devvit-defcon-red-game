import { useState, useEffect, useRef } from 'react';
import { context } from '@devvit/web/client';
import { GameState, GameConfig, ChatMessage } from '../shared/types/api';
import { Globe3D } from './components/Globe3D';
import { ChatFeed } from './components/ChatFeed';
import { ChatInput } from './components/ChatInput';
import { GameOutcome } from './components/GameOutcome';
import { DebugPanel } from './components/DebugPanel';
import { HotlinePanel } from './components/HotlinePanel';
import { EndgameCinematic } from './components/EndgameCinematic';
import { FastForwardModal } from './components/FastForwardModal';
import { SettingsModal } from './components/SettingsModal';
import { useAudio } from './hooks/useAudio';

export const App = () => {
  const [gameState, setGameState] = useState<GameState | null>(null);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [initialTimeSeconds, setInitialTimeSeconds] = useState(1200); // 20 minutes default
  const [gameStarted, setGameStarted] = useState(false);
  const [showDebug, setShowDebug] = useState(false);
  const [showHotline, setShowHotline] = useState(false);
  const [showFastForward, setShowFastForward] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showOutcomeModal, setShowOutcomeModal] = useState(false);
  const [mapCollapsed, setMapCollapsed] = useState(true); // Default to chat on small screens
  const [isTyping, setIsTyping] = useState(false);
  const previousMessageCount = useRef<number>(0);
  const [expectedResponseCount, setExpectedResponseCount] = useState<number>(0);
  const [currentConversationId, setCurrentConversationId] = useState<string | null>(null);
  const [pendingChatInput, setPendingChatInput] = useState<string>('');
  const chatAbortControllerRef = useRef<AbortController | null>(null);
  const [isMobile, setIsMobile] = useState<boolean>(window.innerWidth < 768); // md breakpoint

  // Client-side countdown timer that ticks independently
  const [localCountdown, setLocalCountdown] = useState<number>(1200);
  const lastSyncedServerTime = useRef<number>(1200);

  // Audio system
  const { isMuted, toggleMute, playNotification } = useAudio();

  // Get username from Reddit context
  const username = context.userId || 'anonymous';
  const userDisplayName = context.username;

  // Detect screen size changes
  useEffect(() => {
    const handleResize = () => {
      setIsMobile(window.innerWidth < 768);
    };

    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Client-side countdown ticker - runs independently every second
  useEffect(() => {
    if (!gameStarted || localCountdown <= 0) return;

    const countdownInterval = setInterval(() => {
      setLocalCountdown((prev) => Math.max(0, prev - 1));
    }, 1000);

    return () => clearInterval(countdownInterval);
  }, [gameStarted, localCountdown]);

  // Poll for state updates every second
  useEffect(() => {
    if (!sessionId) return;

    const pollInterval = setInterval(async () => {
      try {
        const response = await fetch(`/api/game/status?sessionId=${sessionId}`);
        if (response.ok) {
          const data = await response.json();

          // Sync local countdown with server if drift is significant (>2 seconds)
          const serverTime = data.state.clock.tMinusSeconds;
          const drift = Math.abs(serverTime - localCountdown);

          if (drift > 2 || lastSyncedServerTime.current !== serverTime) {
            setLocalCountdown(serverTime);
            lastSyncedServerTime.current = serverTime;
          }

          // Preserve optimistic messages until real messages arrive
          setGameState((prevState) => {
            if (!prevState) return data.state;

            // Find optimistic messages (ones with msg_optimistic_ prefix)
            const optimisticMessages = prevState.messages.filter(
              (m) => m.id.startsWith('msg_optimistic_')
            );

            // If there are optimistic messages, merge them with new state
            if (optimisticMessages.length > 0) {
              // Check if a real player message with similar content/timestamp has arrived
              const hasRealPlayerMessage = data.state.messages.some(
                (m: ChatMessage) =>
                  m.role === 'player' &&
                  optimisticMessages.some((opt) =>
                    m.content === opt.content &&
                    Math.abs(m.timestamp - opt.timestamp) < 5000 // Within 5 seconds
                  )
              );

              // If real player message arrived, don't keep optimistic ones
              if (hasRealPlayerMessage) {
                return data.state;
              }

              // Otherwise, keep optimistic messages at the end
              return {
                ...data.state,
                messages: [...data.state.messages, ...optimisticMessages],
              };
            }

            return data.state;
          });
        }
      } catch (err) {
        console.error('Error polling game state:', err);
      }
    }, 1000); // Poll every second

    return () => clearInterval(pollInterval);
  }, [sessionId]);

  // Play notification sound when new advisor messages arrive and clear typing indicator when all responses received
  useEffect(() => {
    if (!gameState) return;

    // If no conversation is being tracked, nothing to do
    if (!currentConversationId || expectedResponseCount === 0) {
      return;
    }

    // Count advisor messages in the current conversation
    const currentConversationMessages = gameState.messages.filter(
      (m) => m.role === 'advisor' && m.conversationId === currentConversationId
    );

    const currentMessageCount = currentConversationMessages.length;

    // Play notification for new messages
    if (currentMessageCount > previousMessageCount.current) {
      playNotification();

      // Clear typing indicator when all expected responses have arrived
      if (currentMessageCount >= expectedResponseCount) {
        console.log(`[TYPING] All ${expectedResponseCount} responses received, clearing typing indicator`);
        setIsTyping(false);
        setExpectedResponseCount(0);
        setCurrentConversationId(null);
      } else {
        console.log(`[TYPING] ${currentMessageCount}/${expectedResponseCount} responses received`);
      }
    }

    previousMessageCount.current = currentMessageCount;
  }, [gameState, playNotification, expectedResponseCount, currentConversationId]);

  // Fallback: Clear typing indicator after 30 seconds if it's still showing
  useEffect(() => {
    if (!isTyping) return;

    const timeout = setTimeout(() => {
      console.log('[TYPING] Timeout - clearing typing indicator after 30 seconds');
      setIsTyping(false);
      setExpectedResponseCount(0);
      setCurrentConversationId(null);
    }, 30000);

    return () => clearTimeout(timeout);
  }, [isTyping]);

  // Auto-start game with configured time and scenario from postData
  useEffect(() => {
    if (!gameStarted && !sessionId) {
      console.log('App.tsx - postData:', context.postData);
      console.log('App.tsx - configuredTime:', context.postData?.configuredTime);
      console.log('App.tsx - scenarioId:', context.postData?.scenarioId);

      const configuredTime = typeof context.postData?.configuredTime === 'number'
        ? context.postData.configuredTime
        : 31; // default 31 minutes (realistic ICBM flight time)

      const scenarioId = typeof context.postData?.scenarioId === 'string'
        ? context.postData.scenarioId
        : undefined; // Let backend pick default if not provided

      console.log('App.tsx - Starting game with time:', configuredTime);
      handleStartGame(configuredTime, scenarioId);
      setGameStarted(true);
    }
  }, []);

  // Keyboard shortcuts: backtick to toggle debug, ESC to close panels
  useEffect(() => {
    const handleKeyPress = (e: KeyboardEvent) => {
      if (e.key === '`') {
        setShowDebug((prev) => !prev);
      } else if (e.key === 'Escape') {
        if (showFastForward) {
          setShowFastForward(false);
        } else if (showHotline) {
          setShowHotline(false);
        } else if (showDebug) {
          setShowDebug(false);
        }
      }
    };

    window.addEventListener('keydown', handleKeyPress);
    return () => window.removeEventListener('keydown', handleKeyPress);
  }, [showDebug, showHotline, showFastForward]);

  // Start new game
  const handleStartGame = async (timeMinutes: number, scenarioId?: string) => {
    setError(null);

    try {
      const config: GameConfig = {
        initialTimeToImpactMinutes: timeMinutes,
        scenarioId,
      };

      const response = await fetch('/api/game/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ config }),
      });

      if (!response.ok) {
        throw new Error('Failed to start game');
      }

      const data = await response.json();
      setSessionId(data.sessionId);
      setGameState(data.state);
      setInitialTimeSeconds(timeMinutes * 60);
    } catch (err) {
      setError('Failed to start game. Please try again.');
      console.error(err);
    }
  };

  // Send chat message to advisors (conference-call mode)
  const handleSendMessage = async (question: string) => {
    if (!sessionId || !gameState) {
      console.error('No sessionId or gameState available');
      return;
    }

    console.log('Sending chat message:', { sessionId, question });

    // Abort any pending chat request - this cancels in-flight requests
    if (chatAbortControllerRef.current) {
      console.log('[CHAT] Aborting previous request');
      chatAbortControllerRef.current.abort();
    }

    // Create new abort controller for this request
    chatAbortControllerRef.current = new AbortController();

    // Cancel any ongoing conversation - reset tracking state
    if (isTyping || expectedResponseCount > 0) {
      console.log('[TYPING] Interrupting previous conversation');
    }
    setExpectedResponseCount(0);
    setCurrentConversationId(null);
    previousMessageCount.current = 0;

    // Optimistic UI update - add player message immediately
    const optimisticMessage: ChatMessage = {
      id: `msg_optimistic_${Date.now()}`,
      timestamp: Date.now(),
      role: 'player',
      from: 'player',
      content: question,
      tMinus: gameState.clock.tMinusSeconds,
    };

    // Add optimistic message to local state
    setGameState((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        messages: [...prev.messages, optimisticMessage],
      };
    });

    // Show typing indicator
    setIsTyping(true);

    try {
      // In conference-call mode, send to walker by default
      // TODO: Update backend to support true conference-call mode
      const response = await fetch('/api/game/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId, advisor: 'walker', question }),
        signal: chatAbortControllerRef.current.signal, // Pass abort signal
      });

      console.log('Chat response status:', response.status);

      if (response.ok) {
        const data = await response.json();
        console.log('Chat response data:', data);

        // Track expected response count and conversation ID for typing indicator
        if (data.expectedResponseCount && data.expectedResponseCount > 0) {
          setExpectedResponseCount(data.expectedResponseCount);
          setCurrentConversationId(data.message?.conversationId || null);
          console.log(`[TYPING] Expecting ${data.expectedResponseCount} advisor responses`);
        } else {
          // No advisor responses expected (e.g., command was executed immediately)
          // Clear typing indicator
          console.log('[TYPING] No advisor responses expected, clearing typing indicator');
          setIsTyping(false);
          setExpectedResponseCount(0);
          setCurrentConversationId(null);
        }

        // State will be updated by polling - it will replace the optimistic message
      } else {
        const errorText = await response.text();
        console.error('Chat error response:', errorText);
        setError('Failed to send message');

        // Remove optimistic message on error
        setGameState((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            messages: prev.messages.filter((m) => m.id !== optimisticMessage.id),
          };
        });
      }
    } catch (err: unknown) {
      // Check if this was an intentional abort (user sent new message)
      if (err instanceof Error && err.name === 'AbortError') {
        console.log('[CHAT] Request aborted - user sent new message');
        // Don't show error, don't remove optimistic message (new message will handle it)
        return;
      }

      console.error('Chat error:', err);
      setError('Failed to send message');

      // Remove optimistic message on error
      setGameState((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          messages: prev.messages.filter((m) => m.id !== optimisticMessage.id),
        };
      });
      // Clear typing indicator on error
      setIsTyping(false);
    }
  };

  // Close outcome modal
  const handleCloseOutcome = () => {
    setShowOutcomeModal(false);
  };

  // Share results as Reddit comment
  const handleShare = async (comment: string) => {
    try {
      const response = await fetch('/api/game/share', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ comment }),
      });

      if (!response.ok) {
        throw new Error('Failed to post comment');
      }

      const data = await response.json();
      console.log('[SHARE] Comment posted:', data.commentId);

      // Show success message
      alert('Results shared! Your comment has been posted.');
    } catch (err) {
      console.error('[SHARE] Error:', err);
      alert('Failed to share results. Please try again.');
    }
  };

  // Restart game
  const handleRestart = async () => {
    setSessionId(null);
    setGameState(null);
    setError(null);
    setShowOutcomeModal(false);

    // Start a new game with the configured time
    const configuredTime = typeof context.postData?.configuredTime === 'number'
      ? context.postData.configuredTime
      : 31; // default 31 minutes (realistic ICBM flight time)

    await handleStartGame(configuredTime);
    setGameStarted(true);
  };

  // Loading screen while game initializes
  if (!gameState) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center p-4">
        <div className="text-center space-y-4">
          <div className="inline-block w-12 h-12 border-4 border-red-500 border-t-transparent rounded-full animate-spin" />
          <p className="text-lg text-red-400 font-mono">INITIALIZING SIMULATION...</p>
        </div>
      </div>
    );
  }

  const showCinematic = gameState.clock.phase === 'cinematicSequence' && gameState.outcome;

  // Handle cinematic completion - show outcome modal
  const handleCinematicComplete = async () => {
    if (!sessionId) return;

    try {
      // Call backend to transition to ended phase
      await fetch('/api/game/complete-cinematic', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId }),
      });

      // Show the outcome modal
      setShowOutcomeModal(true);

      // State will be updated by polling
    } catch (err) {
      console.error('Error completing cinematic:', err);
      setError('Failed to complete cinematic');
    }
  };

  // Handle skipping from terminal mode to cinematic sequence
  const handleSkipToCinematic = async () => {
    if (!sessionId) return;

    try {
      // Call backend to transition to cinematic sequence
      await fetch('/api/game/skip-to-cinematic', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId }),
      });

      // State will be updated by polling - cinematic will show automatically
      console.log('[TERMINAL] Skipping to cinematic sequence');
    } catch (err) {
      console.error('Error skipping to cinematic:', err);
      setError('Failed to end simulation');
    }
  };

  return (
    <div className="h-screen bg-slate-950 text-white flex flex-col overflow-hidden">
      <style>{`
        @keyframes slideDown {
          from {
            transform: translateY(-20px);
            opacity: 0;
          }
          to {
            transform: translateY(0);
            opacity: 1;
          }
        }
      `}</style>
      {/* Main content - map and chat */}
      <div className="flex-1 flex min-h-0 relative">
        {/* Globe - slides in from left on mobile, side by side on desktop */}
        {gameState.threatTracks[0] && (
          <div
            className={`absolute md:relative inset-y-0 left-0 w-full md:w-3/5 bg-slate-950 z-20 md:z-auto transition-transform duration-300 ease-in-out ${
              isMobile && mapCollapsed ? '-translate-x-full' : 'translate-x-0'
            } ${!isMobile && 'flex p-2'}`}
          >
            {/* Control buttons - top left */}
            {(!mapCollapsed || !isMobile) && (
              <div className="absolute top-4 left-4 z-10 flex gap-2">
                {/* Hide map button - visible on mobile only */}
                {isMobile && (
                  <button
                    onClick={() => setMapCollapsed(true)}
                    className="bg-slate-900/90 hover:bg-slate-800 border border-cyan-700 rounded p-2 text-cyan-300 transition-all backdrop-blur-sm flex items-center gap-2"
                    title="Hide map"
                  >
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                    </svg>
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3.055 11H5a2 2 0 012 2v1a2 2 0 002 2 2 2 0 012 2v2.945M8 3.935V5.5A2.5 2.5 0 0010.5 8h.5a2 2 0 012 2 2 2 0 104 0 2 2 0 012-2h1.064M15 20.488V18a2 2 0 012-2h3.064M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                  </button>
                )}

                {/* Mute button - only on desktop when map is showing */}
                {!isMobile && (
                  <button
                    onClick={toggleMute}
                    className="bg-slate-900/90 hover:bg-slate-800 border border-cyan-700 rounded p-2 text-cyan-300 transition-all backdrop-blur-sm"
                    title={isMuted ? "Unmute audio" : "Mute audio"}
                  >
                    {isMuted ? (
                      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z" />
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2" />
                      </svg>
                    ) : (
                      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.536 8.464a5 5 0 010 7.072m2.828-9.9a9 9 0 010 12.728M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z" />
                      </svg>
                    )}
                  </button>
                )}
              </div>
            )}
            <Globe3D
              threatTrack={gameState.threatTracks[0]}
              tMinusSeconds={localCountdown}
              initialTimeSeconds={initialTimeSeconds}
              nuclearAuth={gameState.nuclearAuth}
              usLaunches={gameState.usLaunches || []}
              interceptLaunches={gameState.interceptLaunches || []}
              missiles={gameState.missiles || []}
              interceptBases={gameState.usPosture.interceptBases || []}
              interceptZones={gameState.usPosture.interceptZones || []}
            />
          </div>
        )}

        {/* Chat - always visible, fills space */}
        <div className="flex-1 md:w-2/5 flex flex-col min-h-0 md:border-l border-slate-800">
          {/* Chat header - always visible on mobile, hidden on desktop side-by-side */}
          {isMobile && gameState.threatTracks[0] && (
            <div className="flex-none bg-slate-900 border-b border-slate-800 p-3">
              <div className="flex items-center gap-3">
                {/* Show map button - mobile only */}
                {isMobile && mapCollapsed && (
                  <button
                    onClick={() => setMapCollapsed(false)}
                    className="flex-shrink-0 bg-cyan-900/40 hover:bg-cyan-900/60 border border-cyan-700 rounded p-2 text-cyan-300 transition-all flex items-center gap-2"
                    title="Show map"
                  >
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3.055 11H5a2 2 0 012 2v1a2 2 0 002 2 2 2 0 012 2v2.945M8 3.935V5.5A2.5 2.5 0 0010.5 8h.5a2 2 0 012 2 2 2 0 104 0 2 2 0 012-2h1.064M15 20.488V18a2 2 0 012-2h3.064M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                  </button>
                )}

                {/* Mute button - show on mobile when map is hidden */}
                {isMobile && mapCollapsed && (
                  <button
                    onClick={toggleMute}
                    className="flex-shrink-0 bg-slate-900/90 hover:bg-slate-800 border border-cyan-700 rounded p-2 text-cyan-300 transition-all"
                    title={isMuted ? "Unmute audio" : "Mute audio"}
                  >
                    {isMuted ? (
                      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z" />
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2" />
                      </svg>
                    ) : (
                      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.536 8.464a5 5 0 010 7.072m2.828-9.9a9 9 0 010 12.728M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z" />
                      </svg>
                    )}
                  </button>
                )}

                {/* Countdown */}
                <div className="flex items-center gap-2">
                  <div className="text-xs text-cyan-400 font-mono">T-MINUS</div>
                  <div className="text-lg font-mono font-bold text-red-500 tabular-nums">
                    {Math.floor(gameState.clock.tMinusSeconds / 60)}:{String(gameState.clock.tMinusSeconds % 60).padStart(2, '0')}
                  </div>
                </div>

                {/* Tracking status */}
                <div className="flex-1 text-right">
                  {gameState.threatTracks[0].interceptStatus === 'launched' ? (
                    // Show intercept countdown in green
                    (() => {
                      const activeIntercepts = gameState.missiles?.filter(
                        m => m.type === 'intercept' && m.status === 'inFlight'
                      ) || [];
                      const earliestInterceptTime = activeIntercepts.length > 0
                        ? Math.min(...activeIntercepts.map(m => m.timeToImpact))
                        : null;
                      if (earliestInterceptTime !== null) {
                        const mins = Math.floor(earliestInterceptTime / 60);
                        const secs = Math.floor(earliestInterceptTime % 60);
                        return (
                          <div className="text-xs font-mono font-bold text-green-400">
                            INTERCEPT T-{mins}:{String(secs).padStart(2, '0')}
                          </div>
                        );
                      }
                      return <div className="text-xs font-mono font-bold text-green-400">INTERCEPT</div>;
                    })()
                  ) : (
                    <div className="text-xs font-mono font-bold text-red-500">
                      {gameState.threatTracks[0].interceptStatus === 'none' && 'INBOUND'}
                      {gameState.threatTracks[0].interceptStatus === 'pending' && 'READY'}
                      {gameState.threatTracks[0].interceptStatus === 'success' && 'NEUTRALIZED'}
                      {gameState.threatTracks[0].interceptStatus === 'failure' && 'FAILED'}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          <div className="flex-1 overflow-y-auto min-h-0">
            <ChatFeed messages={gameState.messages} advisors={gameState.advisors} isTyping={isTyping} />
          </div>

          {/* Action bar - Commands, Settings, Fast-Forward, and Hotlines */}
          <div className="flex-none bg-slate-900 border-t border-slate-800 px-3 py-2">
            <div className="flex items-center gap-2">
              <button
                onClick={() => setShowDebug(true)}
                className="flex items-center gap-2 px-3 py-1.5 bg-cyan-900/40 hover:bg-cyan-900/60 border border-cyan-700 rounded text-cyan-300 text-sm font-semibold transition-colors"
                title="View all commands"
              >
                {/* Terminal/Command icon */}
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 9l3 3-3 3m5 0h3M5 20h14a2 2 0 002-2V6a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                </svg>
                <span>Commands</span>
              </button>

              {/* Fast-Forward button - only during preImpact */}
              {gameState.clock.phase === 'preImpact' && (
                <button
                  onClick={() => setShowFastForward(true)}
                  className="flex items-center gap-2 px-3 py-1.5 bg-cyan-900/40 hover:bg-cyan-900/60 border border-cyan-700 rounded text-cyan-300 text-sm font-semibold transition-colors"
                  title="Fast-forward time"
                >
                  {/* Fast-forward icon (double chevron right) */}
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 5l7 7-7 7M5 5l7 7-7 7" />
                  </svg>
                </button>
              )}

              {gameState.activeHotlines && gameState.activeHotlines.length > 0 && (
                <button
                  onClick={() => setShowHotline(true)}
                  className="flex items-center gap-2 px-3 py-1.5 bg-red-900/40 hover:bg-red-900/60 border border-red-700 rounded text-red-300 text-sm font-semibold transition-colors animate-pulse"
                >
                  <span>Hotlines ({gameState.activeHotlines.length})</span>
                </button>
              )}

              <button
                onClick={() => setShowSettings(true)}
                className="flex items-center gap-2 px-3 py-1.5 bg-cyan-900/40 hover:bg-cyan-900/60 border border-cyan-700 rounded text-cyan-300 text-sm font-semibold transition-colors"
                title="Settings"
              >
                {/* Settings/Gear icon */}
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                </svg>
              </button>
            </div>
          </div>

          <div className="flex-none">
            <ChatInput
              onSendMessage={handleSendMessage}
              advisors={gameState.advisors}
              disabled={gameState.clock.phase !== 'preImpact' && gameState.clock.phase !== 'terminalMode'}
              value={pendingChatInput}
              onValueChange={setPendingChatInput}
            />
          </div>
        </div>
      </div>

      {/* Terminal Mode Overlay */}
      {gameState.clock.phase === 'terminalMode' && (
        <div className="fixed inset-0 pointer-events-none z-30">
          {/* Pulsing red border */}
          <div className="absolute inset-0 border-4 md:border-8 border-red-600 animate-pulse" />

          {/* Terminal mode banner */}
          <div className="absolute top-0 left-0 right-0 bg-red-600 text-white py-2 md:py-3 px-4 md:px-6 shadow-2xl pointer-events-auto">
            <div className="max-w-7xl mx-auto flex items-center justify-between gap-4">
              <div className="flex items-center gap-2 md:gap-3">
                <div>
                  <div className="text-sm md:text-xl font-bold font-mono">TERMINAL PERIOD</div>
                  <div className="text-xs opacity-90 hidden md:block">Final orders may be issued</div>
                </div>
              </div>
              <div className="text-right">
                <div className="text-2xl md:text-3xl font-bold font-mono tabular-nums">
                  {Math.floor((gameState.terminalModeTimer || 0) / 60)}:{String(Math.floor((gameState.terminalModeTimer || 0) % 60)).padStart(2, '0')}
                </div>
                <div className="text-xs opacity-75 hidden md:block">TIME REMAINING</div>
              </div>
              <button
                onClick={handleSkipToCinematic}
                className="px-3 md:px-4 py-1.5 md:py-2 bg-white hover:bg-gray-100 text-red-600 font-bold rounded text-xs md:text-sm transition-colors"
              >
                End
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Endgame cinematic sequence */}
      {showCinematic && (
        <EndgameCinematic outcome={gameState.outcome!} onComplete={handleCinematicComplete} />
      )}

      {/* Game outcome modal */}
      {showOutcomeModal && gameState.outcome && (
        <GameOutcome
          outcome={gameState.outcome}
          onRestart={handleCloseOutcome}
          onShare={handleShare}
        />
      )}

      {/* Error toast */}
      {error && (
        <div className="fixed top-4 right-4 bg-red-900 border border-red-600 text-white px-4 py-3 rounded shadow-lg z-50">
          {error}
          <button onClick={() => setError(null)} className="ml-4 font-bold">
            ×
          </button>
        </div>
      )}

      {/* Commands panel (toggle with backtick key) - available to all users */}
      {showDebug && sessionId && gameState && (
        <DebugPanel
          sessionId={sessionId}
          launchCode={gameState.nuclearAuth.launchCode}
          username={username}
          scenarioId={gameState.scenario?.id}
          scenarioName={gameState.scenario?.name}
          isAdmin={userDisplayName?.toLowerCase() === 'flyinglaserturtle'}
          onClose={() => setShowDebug(false)}
          onPrepopulateChat={(text) => {
            setPendingChatInput(text);
            setShowDebug(false);
          }}
        />
      )}

      {/* Hotline panel */}
      {showHotline && sessionId && gameState && (
        <HotlinePanel
          sessionId={sessionId}
          activeHotlines={gameState.activeHotlines || []}
          tMinusSeconds={gameState.clock.tMinusSeconds}
          onClose={() => setShowHotline(false)}
        />
      )}

      {/* Fast-Forward modal */}
      {showFastForward && sessionId && (
        <FastForwardModal
          sessionId={sessionId}
          onClose={() => setShowFastForward(false)}
        />
      )}

      {/* Settings modal */}
      {showSettings && sessionId && gameState && (
        <SettingsModal
          sessionId={sessionId}
          currentGender={gameState.genderPreference}
          onClose={() => setShowSettings(false)}
          onGenderChange={(newGender) => {
            // Update local state immediately for UI responsiveness
            setGameState(prev => prev ? { ...prev, genderPreference: newGender } : null);
          }}
        />
      )}
    </div>
  );
};
