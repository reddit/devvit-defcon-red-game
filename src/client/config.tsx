import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { requestExpandedMode } from '@devvit/web/client';
import './index.css';

function ConfigScreen() {
  const [selectedTime, setSelectedTime] = useState<number | null>(null);
  const [isLaunching, setIsLaunching] = useState(false);

  const timeOptions = [
    { minutes: 5, label: '5 Minutes', description: 'Rapid Crisis' },
    { minutes: 10, label: '10 Minutes', description: 'Standard Scenario' },
    { minutes: 15, label: '15 Minutes', description: 'Extended Decision' },
    { minutes: 20, label: '20 Minutes', description: 'Full Analysis' },
  ];

  const handleStartGame = async (event: React.MouseEvent, minutes: number) => {
    if (isLaunching) return;

    setIsLaunching(true);
    try {
      console.log('config.tsx - Launching game with time:', minutes);
      // Switch to game entrypoint in expanded mode, passing configuration in postData
      await requestExpandedMode(event.nativeEvent, 'game', {
        configuredTime: minutes,
      });
    } catch (error) {
      console.error('Failed to launch game:', error);
      setIsLaunching(false);
    }
  };

  return (
    <div className="relative h-full w-full bg-slate-950 flex flex-col items-center justify-center p-3 overflow-hidden">
      {/* Background effects */}
      <div className="absolute inset-0 bg-gradient-to-b from-red-950/20 to-transparent pointer-events-none" />

      {/* Content */}
      <div className="relative z-10 max-w-2xl w-full space-y-3">
        {/* Title */}
        <div className="text-center space-y-1">
          <h1 className="text-4xl md:text-5xl font-bold text-red-500 tracking-wider font-mono digital-display">
            DEFCON RED
          </h1>
          <p className="text-sm md:text-base text-slate-300 font-mono">
            Nuclear Crisis Simulation
          </p>
        </div>

        {/* Instructions */}
        <div className="bg-slate-900/80 border border-red-900/50 rounded-lg p-3">
          <h2 className="text-sm font-mono text-red-400 mb-1">
            SELECT DECISION TIME
          </h2>
          <p className="text-xs text-slate-400 font-mono leading-relaxed">
            Choose how long you have to make critical decisions before a suspected nuclear missile impacts Chicago.
          </p>
        </div>

        {/* Time selection grid */}
        <div className="grid grid-cols-2 gap-2">
          {timeOptions.map((option) => (
            <button
              key={option.minutes}
              onClick={(e) => {
                setSelectedTime(option.minutes);
                handleStartGame(e, option.minutes);
              }}
              disabled={isLaunching}
              className={`
                group relative p-3 rounded-lg border-2 transition-all
                ${
                  selectedTime === option.minutes
                    ? 'border-red-500 bg-red-950/50'
                    : 'border-red-900/30 hover:border-red-500/50 bg-slate-900/50'
                }
                ${isLaunching ? 'opacity-50 cursor-not-allowed' : 'hover:bg-slate-900/80 cursor-pointer'}
              `}
            >
              <div className="space-y-1">
                <div className="text-xl md:text-2xl font-bold text-red-400 font-mono">
                  {option.label}
                </div>
                <div className="text-xs text-slate-400 font-mono">
                  {option.description}
                </div>
              </div>

              {/* Hover effect */}
              <div className="absolute inset-0 border-2 border-red-500/0 group-hover:border-red-500/20 rounded-lg transition-colors pointer-events-none" />
            </button>
          ))}
        </div>

        {/* Launch indicator */}
        {isLaunching && (
          <div className="text-center py-2">
            <div className="inline-block w-5 h-5 border-2 border-red-500 border-t-transparent rounded-full animate-spin" />
            <p className="text-xs text-red-400 font-mono mt-1">INITIALIZING...</p>
          </div>
        )}

        {/* Warning banner */}
        <div className="bg-red-950/30 border-l-4 border-red-500 p-2 rounded">
          <p className="text-xs text-slate-400 font-mono leading-tight">
            <span className="text-red-400 font-bold">WARNING:</span> Educational simulation only.
          </p>
        </div>
      </div>
    </div>
  );
}

// Mount the component
const root = document.getElementById('root');
if (root) {
  createRoot(root).render(
    <StrictMode>
      <ConfigScreen />
    </StrictMode>
  );
}
