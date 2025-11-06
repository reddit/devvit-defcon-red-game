import { useState } from 'react';
import { Advisor } from '../../shared/types/api';
import { ParticipantsModal } from './ParticipantsModal';

interface ChatInputProps {
  onSendMessage: (message: string) => void;
  advisors: Record<string, Advisor>;
  disabled?: boolean;
}

export function ChatInput({ onSendMessage, advisors, disabled }: ChatInputProps) {
  const [message, setMessage] = useState('');
  const [showParticipants, setShowParticipants] = useState(false);

  const advisorCount = Object.keys(advisors).length;
  const participantCount = advisorCount + 1; // +1 for player

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    if (!message.trim() || disabled) {
      return;
    }

    onSendMessage(message.trim());
    setMessage('');
  };

  return (
    <>
      <div className="border-t border-slate-700 bg-slate-900 p-4">
        {/* Participants header */}
        <div className="mb-3 flex items-center justify-between">
          <button
            onClick={() => setShowParticipants(true)}
            className="flex items-center gap-2 text-xs text-slate-400 hover:text-slate-200 transition-colors group"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z"
              />
            </svg>
            <span className="group-hover:underline">
              {participantCount} participant{participantCount !== 1 ? 's' : ''} in conference
            </span>
          </button>
          <div className="flex items-center gap-1">
            <div className="w-2 h-2 bg-red-500 rounded-full animate-pulse" />
            <span className="text-xs text-slate-500 font-mono">SECURE LINE</span>
          </div>
        </div>

        {/* Input form */}
        <form onSubmit={handleSubmit} className="flex gap-2">
          <input
            type="text"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Enter orders or questions for your advisors..."
            disabled={disabled}
            className="flex-1 bg-slate-800 text-white rounded-lg px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-50 disabled:cursor-not-allowed placeholder:text-slate-500"
          />
          <button
            type="submit"
            disabled={disabled || !message.trim()}
            className="bg-blue-600 hover:bg-blue-700 text-white px-6 py-3 rounded-lg font-medium text-sm transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Send
          </button>
        </form>
      </div>

      {/* Participants Modal */}
      {showParticipants && (
        <ParticipantsModal advisors={advisors} onClose={() => setShowParticipants(false)} />
      )}
    </>
  );
}
