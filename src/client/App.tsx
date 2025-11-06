import { useState, useEffect } from 'react';
import { GameState, AdvisorId, GameConfig } from '../shared/types/api';
import { CountdownTimer } from './components/CountdownTimer';
import { MissileMap } from './components/MissileMap';
import { ChatFeed } from './components/ChatFeed';
import { ChatInput } from './components/ChatInput';
import { GameOutcome } from './components/GameOutcome';

export const App = () => {
  const [gameState, setGameState] = useState<GameState | null>(null);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [initialTimeSeconds, setInitialTimeSeconds] = useState(1200); // 20 minutes default

  // Poll for state updates every second
  useEffect(() => {
    if (!sessionId) return;

    const pollInterval = setInterval(async () => {
      try {
        const response = await fetch(`/api/game/status?sessionId=${sessionId}`);
        if (response.ok) {
          const data = await response.json();
          setGameState(data.state);
        }
      } catch (err) {
        console.error('Error polling game state:', err);
      }
    }, 1000); // Poll every second

    return () => clearInterval(pollInterval);
  }, [sessionId]);

  // Start new game
  const handleStartGame = async (timeMinutes: number) => {
    setLoading(true);
    setError(null);

    try {
      const config: GameConfig = {
        initialTimeToImpactMinutes: timeMinutes,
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
    } finally {
      setLoading(false);
    }
  };

  // Send chat message to advisor
  const handleSendMessage = async (advisor: AdvisorId, question: string) => {
    if (!sessionId) return;

    try {
      const response = await fetch('/api/game/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId, advisor, question }),
      });

      if (response.ok) {
        // State will be updated by polling
      } else {
        setError('Failed to send message');
      }
    } catch (err) {
      setError('Failed to send message');
      console.error(err);
    }
  };

  // Restart game
  const handleRestart = () => {
    setSessionId(null);
    setGameState(null);
    setError(null);
  };

  // Start screen
  if (!gameState) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-slate-900 rounded-lg border border-slate-700 p-6">
          <h1 className="text-3xl font-bold mb-2 text-center font-mono text-red-500">
            DEFCON RED
          </h1>
          <p className="text-sm text-slate-400 mb-6 text-center">
            Nuclear Crisis Simulation
          </p>

          <div className="mb-6">
            <label className="block text-sm text-slate-400 mb-2">Select Scenario Difficulty:</label>
            <div className="space-y-2">
              <button
                onClick={() => handleStartGame(20)}
                disabled={loading}
                className="w-full bg-green-700 hover:bg-green-800 text-white font-medium py-3 rounded transition-colors disabled:opacity-50"
              >
                Easy (20 minutes)
              </button>
              <button
                onClick={() => handleStartGame(10)}
                disabled={loading}
                className="w-full bg-yellow-700 hover:bg-yellow-800 text-white font-medium py-3 rounded transition-colors disabled:opacity-50"
              >
                Medium (10 minutes)
              </button>
              <button
                onClick={() => handleStartGame(5)}
                disabled={loading}
                className="w-full bg-orange-700 hover:bg-orange-800 text-white font-medium py-3 rounded transition-colors disabled:opacity-50"
              >
                Hard (5 minutes)
              </button>
              <button
                onClick={() => handleStartGame(2)}
                disabled={loading}
                className="w-full bg-red-700 hover:bg-red-800 text-white font-medium py-3 rounded transition-colors disabled:opacity-50"
              >
                Extreme (2 minutes)
              </button>
            </div>
          </div>

          {error && <div className="text-red-500 text-sm text-center">{error}</div>}
        </div>
      </div>
    );
  }

  const showOutcome = gameState.clock.phase === 'ended' && gameState.outcome;

  return (
    <div className="h-screen bg-slate-950 text-white flex flex-col overflow-hidden">
      {/* Timer header - only shown on desktop */}
      <div className="hidden md:flex flex-none p-3 justify-center border-b border-slate-800 bg-black/50">
        <CountdownTimer tMinusSeconds={gameState.clock.tMinusSeconds} />
      </div>

      {/* Main content - map and chat side by side */}
      <div className="flex-1 flex flex-col md:flex-row min-h-0">
        {/* Map - 60% width on desktop, top on mobile */}
        {gameState.threatTracks[0] && (
          <div className="relative flex-1 md:w-3/5 p-2">
            <MissileMap
              threatTrack={gameState.threatTracks[0]}
              tMinusSeconds={gameState.clock.tMinusSeconds}
              initialTimeSeconds={initialTimeSeconds}
            />
            {/* Timer overlay - only shown on mobile */}
            <div className="md:hidden absolute top-3 left-1/2 transform -translate-x-1/2 z-10">
              <CountdownTimer tMinusSeconds={gameState.clock.tMinusSeconds} />
            </div>
          </div>
        )}

        {/* Chat - 40% width on desktop, bottom on mobile */}
        <div className="flex-1 md:w-2/5 flex flex-col min-h-0 border-t md:border-t-0 md:border-l border-slate-800">
          <div className="flex-1 overflow-y-auto min-h-0">
            <ChatFeed messages={gameState.messages} />
          </div>
          <div className="flex-none">
            <ChatInput
              onSendMessage={handleSendMessage}
              disabled={gameState.clock.phase !== 'preImpact'}
            />
          </div>
        </div>
      </div>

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
    </div>
  );
};
