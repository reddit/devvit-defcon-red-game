import { useState } from 'react';

interface FastForwardModalProps {
  sessionId: string;
  onClose: () => void;
}

export function FastForwardModal({ sessionId, onClose }: FastForwardModalProps) {
  const [isSkipping, setIsSkipping] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleFastForward = async (skipSeconds: number) => {
    setIsSkipping(true);
    setError(null);

    try {
      const response = await fetch('/api/dev/fast-forward', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId, skipSeconds }),
      });

      if (response.ok) {
        const data = await response.json();
        console.log('[FAST-FORWARD]', data.message, `- Fired ${data.skippedEvents} events`);
        // Close modal on success
        onClose();
      } else {
        const errorData = await response.json();
        setError(errorData.error || 'Failed to fast-forward');
      }
    } catch (err) {
      console.error('Error fast-forwarding:', err);
      setError('Network error');
    } finally {
      setIsSkipping(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 z-50">
      <div className="max-w-md w-full rounded-lg border-2 border-cyan-600 bg-slate-900 p-6 animate-fade-in">
        {/* Title */}

        {/* Error message */}
        {error && (
          <div className="bg-red-900/40 border border-red-600 rounded p-3 mb-4">
            <p className="text-red-300 text-sm">{error}</p>
          </div>
        )}

        {/* Skip options */}
        <div className="space-y-3 mb-6">
          <button
            onClick={() => handleFastForward(30)}
            disabled={isSkipping}
            className="w-full bg-cyan-900/40 hover:bg-cyan-900/60 border border-cyan-700 rounded-lg p-4 text-cyan-300 font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <div className="text-lg">Skip 30 seconds</div>
          </button>

          <button
            onClick={() => handleFastForward(60)}
            disabled={isSkipping}
            className="w-full bg-cyan-900/40 hover:bg-cyan-900/60 border border-cyan-700 rounded-lg p-4 text-cyan-300 font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <div className="text-lg">Skip 1 minute</div>
          </button>

          <button
            onClick={() => handleFastForward(300)}
            disabled={isSkipping}
            className="w-full bg-cyan-900/40 hover:bg-cyan-900/60 border border-cyan-700 rounded-lg p-4 text-cyan-300 font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <div className="text-lg">Skip 5 minutes</div>            
          </button>
        </div>

        {/* Loading indicator */}
        {isSkipping && (
          <div className="text-center mb-4">
            <div className="inline-block w-6 h-6 border-2 border-cyan-500 border-t-transparent rounded-full animate-spin" />
            <p className="text-cyan-400 text-sm mt-2">Skipping...</p>
          </div>
        )}

        {/* Cancel button */}
        <button
          onClick={onClose}
          disabled={isSkipping}
          className="w-full bg-slate-700 hover:bg-slate-600 text-white font-semibold py-3 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}
