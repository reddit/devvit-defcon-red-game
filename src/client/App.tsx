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
import { useAudio } from './hooks/useAudio';

export const App = () => {
  const [gameState, setGameState] = useState<GameState | null>(null);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [initialTimeSeconds, setInitialTimeSeconds] = useState(1200); // 20 minutes default
  const [gameStarted, setGameStarted] = useState(false);
  const [showDebug, setShowDebug] = useState(false);
  const [showHotline, setShowHotline] = useState(false);
  const [mapCollapsed, setMapCollapsed] = useState(false);
  const [isTyping, setIsTyping] = useState(false);
  const previousMessageCount = useRef<number>(0);
  const [expectedResponseCount, setExpectedResponseCount] = useState<number>(0);
  const [currentConversationId, setCurrentConversationId] = useState<string | null>(null);

  // Audio system
  const { isMuted, toggleMute, playNotification } = useAudio();

  // Get username from Reddit context
  const username = context.userId || 'anonymous';

  // Poll for state updates every second
  useEffect(() => {
    if (!sessionId) return;

    const pollInterval = setInterval(async () => {
      try {
        const response = await fetch(`/api/game/status?sessionId=${sessionId}`);
        if (response.ok) {
          const data = await response.json();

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

    // Count advisor messages in the current conversation
    const currentConversationMessages = gameState.messages.filter(
      (m) => m.role === 'advisor' && m.conversationId === currentConversationId
    );

    const currentMessageCount = currentConversationMessages.length;

    if (previousMessageCount.current > 0 && currentMessageCount > previousMessageCount.current) {
      playNotification();

      // Clear typing indicator ONLY when all expected responses have arrived
      if (expectedResponseCount > 0 && currentMessageCount >= expectedResponseCount) {
        console.log(`[TYPING] All ${expectedResponseCount} responses received, clearing typing indicator`);
        setIsTyping(false);
        setExpectedResponseCount(0);
        setCurrentConversationId(null);
      } else {
        console.log(`[TYPING] ${currentMessageCount}/${expectedResponseCount} responses received, keeping typing indicator active`);
      }
    }

    previousMessageCount.current = currentMessageCount;
  }, [gameState, playNotification, expectedResponseCount, currentConversationId]);

  // Auto-start game with configured time and scenario from postData
  useEffect(() => {
    if (!gameStarted && !sessionId) {
      console.log('App.tsx - postData:', context.postData);
      console.log('App.tsx - configuredTime:', context.postData?.configuredTime);
      console.log('App.tsx - scenarioId:', context.postData?.scenarioId);

      const configuredTime = typeof context.postData?.configuredTime === 'number'
        ? context.postData.configuredTime
        : 20; // default 20 minutes

      const scenarioId = typeof context.postData?.scenarioId === 'string'
        ? context.postData.scenarioId
        : undefined; // Let backend pick default if not provided

      console.log('App.tsx - Starting game with time:', configuredTime, 'scenarioId:', scenarioId);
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
        if (showHotline) {
          setShowHotline(false);
        } else if (showDebug) {
          setShowDebug(false);
        }
      }
    };

    window.addEventListener('keydown', handleKeyPress);
    return () => window.removeEventListener('keydown', handleKeyPress);
  }, [showDebug, showHotline]);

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
      });

      console.log('Chat response status:', response.status);

      if (response.ok) {
        const data = await response.json();
        console.log('Chat response data:', data);

        // Track expected response count and conversation ID for typing indicator
        if (data.expectedResponseCount) {
          setExpectedResponseCount(data.expectedResponseCount);
          console.log(`[TYPING] Expecting ${data.expectedResponseCount} advisor responses`);
        }

        // Get conversation ID from first response
        if (data.message?.conversationId) {
          setCurrentConversationId(data.message.conversationId);
        }

        // Reset message count tracker for new conversation
        previousMessageCount.current = 0;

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
    } catch (err) {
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

  // Restart game
  const handleRestart = async () => {
    setSessionId(null);
    setGameState(null);
    setError(null);

    // Start a new game with the configured time
    const configuredTime = typeof context.postData?.configuredTime === 'number'
      ? context.postData.configuredTime
      : 20; // default 20 minutes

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

  const showOutcome = gameState.clock.phase === 'ended' && gameState.outcome;
  const showCinematic = gameState.clock.phase === 'cinematicSequence' && gameState.outcome;

  // Handle cinematic completion - transition to ended phase
  const handleCinematicComplete = async () => {
    if (!sessionId) return;

    try {
      // Call backend to transition to ended phase
      await fetch('/api/game/complete-cinematic', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId }),
      });
      // State will be updated by polling
    } catch (err) {
      console.error('Error completing cinematic:', err);
      setError('Failed to complete cinematic');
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
      {/* Main content - map and chat side by side */}
      <div className="flex-1 flex flex-col md:flex-row min-h-0">
        {/* Globe - 60% width on desktop, collapsible on mobile */}
        {gameState.threatTracks[0] && (
          <div
            className={`md:w-3/5 relative overflow-hidden transition-all duration-500 ease-in-out ${
              mapCollapsed
                ? 'max-h-0 opacity-0 md:max-h-full md:opacity-100 md:flex md:p-2'
                : 'flex-1 max-h-screen opacity-100 p-2'
            }`}
            style={{
              transform: mapCollapsed ? 'translateY(-20px)' : 'translateY(0)',
              transition: 'all 0.5s ease-in-out'
            }}
          >
            {/* Control buttons - top left */}
            {!mapCollapsed && (
              <div className="absolute top-4 left-4 z-10 flex gap-2">
                {/* Minimize button - visible on mobile/tablet */}
                <button
                  onClick={() => setMapCollapsed(true)}
                  className="md:hidden bg-slate-900/90 hover:bg-slate-800 border border-cyan-700 rounded p-2 text-cyan-300 transition-all backdrop-blur-sm"
                  title="Minimize map"
                >
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                  </svg>
                </button>

                {/* Mute button */}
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
              </div>
            )}
            <Globe3D
              threatTrack={gameState.threatTracks[0]}
              tMinusSeconds={gameState.clock.tMinusSeconds}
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

        {/* Collapsed map header - shows when map is minimized */}
        {gameState.threatTracks[0] && mapCollapsed && (
          <div
            className="md:hidden flex-none bg-slate-900 border-b border-slate-800 p-3 transition-all duration-500 ease-in-out"
            style={{
              animation: 'slideDown 0.5s ease-out',
              opacity: mapCollapsed ? 1 : 0
            }}
          >
            <div className="flex items-center gap-3">
              {/* Expand button - positioned on left */}
              <button
                onClick={() => setMapCollapsed(false)}
                className="flex-shrink-0 bg-cyan-900/40 hover:bg-cyan-900/60 border border-cyan-700 rounded p-2 text-cyan-300 transition-all"
                title="Show map"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 15l7-7 7 7" />
                </svg>
              </button>

              {/* Countdown */}
              <div className="flex items-center gap-2">
                <div className="text-xs text-cyan-400 font-mono">T-MINUS</div>
                <div className="text-lg font-mono font-bold text-red-500 tabular-nums">
                  {Math.floor(gameState.clock.tMinusSeconds / 60)}:{String(gameState.clock.tMinusSeconds % 60).padStart(2, '0')}
                </div>
              </div>

              {/* Tracking status */}
              <div className="flex-1 text-right">
                <div className="text-xs font-mono font-bold text-red-500">
                  {gameState.threatTracks[0].interceptStatus === 'none' && 'INBOUND'}
                  {gameState.threatTracks[0].interceptStatus === 'launched' && 'INTERCEPT'}
                  {gameState.threatTracks[0].interceptStatus === 'success' && 'NEUTRALIZED'}
                  {gameState.threatTracks[0].interceptStatus === 'failure' && 'FAILED'}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Chat - 40% width on desktop, bottom on mobile */}
        <div className="flex-1 md:w-2/5 flex flex-col min-h-0 border-t md:border-t-0 md:border-l border-slate-800">
          <div className="flex-1 overflow-y-auto min-h-0">
            <ChatFeed messages={gameState.messages} isTyping={isTyping} />
          </div>

          {/* Action bar - Commands and Hotlines */}
          <div className="flex-none bg-slate-900 border-t border-slate-800 px-3 py-2">
            <div className="flex items-center gap-2">
              <button
                onClick={() => setShowDebug(true)}
                className="flex items-center gap-2 px-3 py-1.5 bg-cyan-900/40 hover:bg-cyan-900/60 border border-cyan-700 rounded text-cyan-300 text-sm font-semibold transition-colors"
                title="View all commands"
              >
                <span>⌨️</span>
                <span>Commands</span>
              </button>
              {gameState.activeHotlines && gameState.activeHotlines.length > 0 && (
                <button
                  onClick={() => setShowHotline(true)}
                  className="flex items-center gap-2 px-3 py-1.5 bg-red-900/40 hover:bg-red-900/60 border border-red-700 rounded text-red-300 text-sm font-semibold transition-colors animate-pulse"
                >
                  <span>📞</span>
                  <span>Hotlines ({gameState.activeHotlines.length})</span>
                </button>
              )}
            </div>
          </div>

          <div className="flex-none">
            <ChatInput
              onSendMessage={handleSendMessage}
              advisors={gameState.advisors}
              disabled={gameState.clock.phase !== 'preImpact' && gameState.clock.phase !== 'terminalMode'}
            />
          </div>
        </div>
      </div>

      {/* Terminal Mode Overlay */}
      {gameState.clock.phase === 'terminalMode' && (
        <div className="fixed inset-0 pointer-events-none z-30">
          {/* Pulsing red border */}
          <div className="absolute inset-0 border-8 border-red-600 animate-pulse" />

          {/* Terminal mode banner */}
          <div className="absolute top-0 left-0 right-0 bg-red-600 text-white py-4 px-6 shadow-2xl pointer-events-auto">
            <div className="max-w-7xl mx-auto flex items-center justify-between">
              <div className="flex items-center gap-4">
                <span className="text-3xl">⏱️</span>
                <div>
                  <div className="text-2xl font-bold font-mono">TERMINAL COMMAND PERIOD</div>
                  <div className="text-sm opacity-90">Final orders may be issued</div>
                </div>
              </div>
              <div className="text-right">
                <div className="text-4xl font-bold font-mono tabular-nums">
                  {Math.floor((gameState.terminalModeTimer || 0) / 60)}:{String(Math.floor((gameState.terminalModeTimer || 0) % 60)).padStart(2, '0')}
                </div>
                <div className="text-xs opacity-75">TIME REMAINING</div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Endgame cinematic sequence */}
      {showCinematic && (
        <EndgameCinematic outcome={gameState.outcome!} onComplete={handleCinematicComplete} />
      )}

      {/* Game outcome modal */}
      {showOutcome && <GameOutcome outcome={gameState.outcome!} onRestart={handleRestart} />}

      {/* Error toast */}
      {error && (
        <div className="fixed top-4 right-4 bg-red-900 border border-red-600 text-white px-4 py-3 rounded shadow-lg z-50">
          {error}
          <button onClick={() => setError(null)} className="ml-4 font-bold">
            ×
          </button>
        </div>
      )}

      {/* Debug panel (toggle with backtick key) */}
      {showDebug && sessionId && gameState && (
        <DebugPanel
          sessionId={sessionId}
          launchCode={gameState.nuclearAuth.launchCode}
          username={username}
          onClose={() => setShowDebug(false)}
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
    </div>
  );
};
