import { StrictMode, useState, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { context, requestExpandedMode } from '@devvit/web/client';
import { ScenarioId } from '../shared/types/game';
import './index.css';

interface GlobalStats {
  totalSessions: number;
  nuclearWars: number;
}

function ScenarioBriefing() {
  const [showNotification, setShowNotification] = useState(false);
  const [typedText, setTypedText] = useState('');
  const [showButton, setShowButton] = useState(false);
  const [stats, setStats] = useState<GlobalStats | null>(null);

  // Get scenario data from postData
  const scenarioId = (context.postData?.scenarioId as ScenarioId) || 'rogue_dprk_slbm';
  const configuredTime = (context.postData?.configuredTime as number) || 31;

  // Fetch global stats
  useEffect(() => {
    fetch('/api/stats')
      .then(res => res.json())
      .then(data => setStats(data))
      .catch(() => setStats(null));
  }, []);

  // Countdown starts at configured time + 10 seconds
  const initialSeconds = (configuredTime * 60) + 10;
  const [countdown, setCountdown] = useState(initialSeconds);

  const alertMessage = 'ATTN: POTUS - NUCLEAR LAUNCH DETECTED. AWAITING YOUR INSTRUCTIONS.';

  // Countdown timer effect - continuously counts down
  useEffect(() => {
    const interval = setInterval(() => {
      setCountdown((prev) => Math.max(0, prev - 1));
    }, 1000);

    return () => clearInterval(interval);
  }, []);

  // Show button first after 0.8 seconds
  useEffect(() => {
    const timer = setTimeout(() => {
      setShowButton(true);
    }, 800);

    return () => clearTimeout(timer);
  }, []);

  // Show notification after button, then start typing
  useEffect(() => {
    const timer = setTimeout(() => {
      setShowNotification(true);
    }, 4000);

    return () => clearTimeout(timer);
  }, []);

  // Typewriter effect for the alert message
  useEffect(() => {
    if (!showNotification) return;

    let currentIndex = 0;
    const typingInterval = setInterval(() => {
      if (currentIndex <= alertMessage.length) {
        setTypedText(alertMessage.slice(0, currentIndex));
        currentIndex++;
      } else {
        clearInterval(typingInterval);
      }
    }, 50); // 50ms per character for typewriter effect

    return () => clearInterval(typingInterval);
  }, [showNotification]);

  // Auto-dismiss notification after it's been fully typed and visible for 3 seconds
  useEffect(() => {
    if (typedText.length < alertMessage.length) return; // Wait for typing to complete

    const dismissTimer = setTimeout(() => {
      setShowNotification(false);
    }, 3000); // Show for 3 seconds after typing completes

    return () => clearTimeout(dismissTimer);
  }, [typedText]);

  const handleEnterGame = async (event: React.MouseEvent) => {
    await requestExpandedMode(event.nativeEvent, 'game', { scenarioId, configuredTime });
  };

  // Format countdown as MM:SS
  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  return (
    <div className="h-screen w-full bg-black text-white flex flex-col items-center justify-center overflow-hidden relative p-2">
      {/* CRT Screen effect container */}
      <div className="absolute inset-0 pointer-events-none z-0">
        {/* Scanlines */}
        <div
          className="absolute inset-0 opacity-10"
          style={{
            backgroundImage: 'repeating-linear-gradient(0deg, transparent, transparent 2px, rgba(0, 255, 0, 0.03) 2px, rgba(0, 255, 0, 0.03) 4px)',
          }}
        />

        {/* Phosphor glow */}
        <div
          className="absolute inset-0 opacity-20"
          style={{
            background: 'radial-gradient(ellipse at center, transparent 0%, rgba(0, 0, 0, 0.3) 100%)',
            boxShadow: 'inset 0 0 100px rgba(0, 255, 0, 0.05)',
          }}
        />

        {/* Flicker effect */}
        <div
          className="absolute inset-0 animate-pulse opacity-5"
          style={{
            background: 'rgba(0, 255, 0, 0.02)',
            animation: 'flicker 0.15s infinite',
          }}
        />
      </div>

      {/* Content - compact for 320px height */}
      <div className="w-full max-w-md flex flex-col items-center justify-center space-y-1.5 px-3 relative z-10">
        {/* DEFCON Video - compact with bottom crop */}
        <div className="text-center overflow-hidden">
          <video
            autoPlay
            muted
            loop
            playsInline
            className="w-full"
            style={{
              clipPath: 'inset(0 0 20px 0)',
              marginBottom: '-20px',
              maxWidth: '280px'
            }}
          >
            <source src="/defcon_compressed.mp4" type="video/mp4" />
          </video>
        </div>

        {/* Countdown - compact */}
        <div className="text-center">
          <div
            className="text-amber-400 text-2xl font-bold font-mono tabular-nums"
            style={{
              textShadow: '0 0 10px rgba(251, 191, 36, 0.8)',
              fontFamily: 'monospace',
            }}
          >
            {formatTime(countdown)}
          </div>
          <div
            className="text-amber-400/50 text-[10px] font-mono tracking-wider mt-0.5"
            style={{
              textShadow: '0 0 5px rgba(251, 191, 36, 0.4)',
            }}
          >
            TIME TO IMPACT
          </div>
        </div>

        {/* Alert message - push notification style */}
        <div
          className={`fixed top-2 left-2 right-2 max-w-md mx-auto z-50 transition-all duration-700 ease-out ${
            showNotification
              ? 'translate-y-0 opacity-100'
              : '-translate-y-full opacity-0'
          }`}
        >
          <div
            className="bg-red-950/95 border-l-4 border-red-500 p-1.5 rounded-sm min-h-[2.5rem] backdrop-blur-sm"
            style={{
              boxShadow: '0 4px 20px rgba(239, 68, 68, 0.5), 0 0 15px rgba(239, 68, 68, 0.3)',
            }}
          >
            <p
              className="text-red-100 text-[11px] font-mono tracking-wide leading-tight"
              style={{
                textShadow: '0 0 5px rgba(254, 226, 226, 0.3)',
              }}
            >
              {typedText}
              {typedText.length < alertMessage.length && (
                <span className="inline-block w-1 h-2.5 bg-red-400 ml-1 animate-pulse" />
              )}
            </p>
          </div>
        </div>

        {/* Conference call notification button - appears after typing */}
        <div
          className={`w-full transition-all duration-500 ease-out ${
            showButton
              ? 'opacity-100 translate-y-0'
              : 'opacity-0 translate-y-4'
          }`}
        >
          <button
            onClick={handleEnterGame}
            className="w-full bg-blue-600/90 hover:bg-blue-600 text-white px-2.5 py-1.5 rounded-lg border border-blue-400/30 cursor-pointer transition-all shadow-lg hover:shadow-xl animate-pulse-subtle"
            style={{
              boxShadow: '0 4px 20px rgba(37, 99, 235, 0.4)',
            }}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-1.5">
                {/* Video camera icon */}
                <div className="bg-blue-500 rounded-full p-1">
                  <svg className="w-3 h-3 text-white" fill="currentColor" viewBox="0 0 20 20">
                    <path d="M2 6a2 2 0 012-2h6a2 2 0 012 2v8a2 2 0 01-2 2H4a2 2 0 01-2-2V6zM14.553 7.106A1 1 0 0014 8v4a1 1 0 00.553.894l2 1A1 1 0 0018 13V7a1 1 0 00-1.447-.894l-2 1z" />
                  </svg>
                </div>
                <div className="text-left">
                  <div className="text-xs font-semibold">Situation Room</div>
                  <div className="text-[10px] text-blue-200">Tap to join</div>
                </div>
              </div>
              <div className="text-base font-bold">JOIN</div>
            </div>
          </button>
        </div>

        {/* Global stats - compact display */}
        {stats && stats.totalSessions > 0 && (
          <div
            className={`w-full flex justify-center gap-4 transition-all duration-500 ease-out ${
              showButton ? 'opacity-100' : 'opacity-0'
            }`}
          >
            <div className="text-center">
              <div
                className="text-green-400 text-sm font-bold font-mono tabular-nums"
                style={{ textShadow: '0 0 8px rgba(74, 222, 128, 0.6)' }}
              >
                {stats.totalSessions.toLocaleString()}
              </div>
              <div className="text-green-400/60 text-[9px] font-mono tracking-wider">
                CRISES MANAGED
              </div>
            </div>
            <div className="text-center">
              <div
                className="text-red-400 text-sm font-bold font-mono tabular-nums"
                style={{ textShadow: '0 0 8px rgba(248, 113, 113, 0.6)' }}
              >
                {stats.nuclearWars.toLocaleString()}
              </div>
              <div className="text-red-400/60 text-[9px] font-mono tracking-wider">
                NUCLEAR WARS
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Add custom animations */}
      <style>{`
        @keyframes flicker {
          0%, 100% { opacity: 0.05; }
          50% { opacity: 0.03; }
        }

        @keyframes pulse-subtle {
          0%, 100% {
            opacity: 1;
            transform: scale(1);
          }
          50% {
            opacity: 0.95;
            transform: scale(1.02);
          }
        }

        .animate-pulse-subtle {
          animation: pulse-subtle 2s ease-in-out infinite;
        }
      `}</style>
    </div>
  );
}

// Mount the component
const root = document.getElementById('root');
if (root) {
  createRoot(root).render(
    <StrictMode>
      <ScenarioBriefing />
    </StrictMode>
  );
}
