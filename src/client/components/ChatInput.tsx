import { useState } from 'react';
import { AdvisorId } from '../../shared/types/api';

interface ChatInputProps {
  onSendMessage: (advisor: AdvisorId, message: string) => void;
  disabled?: boolean;
}

export function ChatInput({ onSendMessage, disabled }: ChatInputProps) {
  const [message, setMessage] = useState('');
  const [selectedAdvisor, setSelectedAdvisor] = useState<AdvisorId>('walker');

  const advisors: { id: AdvisorId; name: string; role: string }[] = [
    { id: 'walker', name: 'Walker', role: 'Tactical' },
    { id: 'baerington', name: 'Baerington', role: 'Diplomatic' },
    { id: 'brady', name: 'Brady', role: 'Military' },
  ];

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    if (!message.trim() || disabled) {
      return;
    }

    onSendMessage(selectedAdvisor, message.trim());
    setMessage('');
  };

  return (
    <div className="border-t border-slate-700 bg-slate-900 p-4">
      {/* Advisor selector */}
      <div className="flex gap-2 mb-3">
        {advisors.map((advisor) => (
          <button
            key={advisor.id}
            onClick={() => setSelectedAdvisor(advisor.id)}
            disabled={disabled}
            className={`flex-1 px-3 py-2 rounded-lg text-xs font-medium transition-colors ${
              selectedAdvisor === advisor.id
                ? 'bg-blue-600 text-white'
                : 'bg-slate-800 text-slate-400 hover:bg-slate-700'
            } ${disabled ? 'opacity-50 cursor-not-allowed' : ''}`}
          >
            <div>{advisor.name}</div>
            <div className="text-[10px] opacity-70">{advisor.role}</div>
          </button>
        ))}
      </div>

      {/* Input form */}
      <form onSubmit={handleSubmit} className="flex gap-2">
        <input
          type="text"
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder={`Ask ${advisors.find((a) => a.id === selectedAdvisor)?.name} a question...`}
          disabled={disabled}
          className="flex-1 bg-slate-800 text-white rounded-lg px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-50 disabled:cursor-not-allowed"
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
  );
}
