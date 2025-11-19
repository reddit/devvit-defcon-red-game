import { useState, useRef, useEffect } from 'react';
import { Advisor } from '../../shared/types/api';
import { ParticipantsModal } from './ParticipantsModal';
import { Autocomplete, AutocompleteSuggestion } from './Autocomplete';

interface ChatInputProps {
  onSendMessage: (message: string) => void;
  advisors: Record<string, Advisor>;
  disabled?: boolean;
}

// Define autocomplete suggestions
const ADVISOR_SUGGESTIONS: AutocompleteSuggestion[] = [
  { value: '@walker', label: '@walker', description: 'Capt. Olivia Walker - Situation Room Watch Officer', category: 'advisor' },
  { value: '@baerington', label: '@baerington', description: 'Jake Baerington - Deputy National Security Advisor', category: 'advisor' },
  { value: '@brady', label: '@brady', description: 'Gen. Anthony Brady - STRATCOM Commander', category: 'advisor' },
  { value: '@secdef', label: '@secdef', description: 'Raymond Hayes - Secretary of Defense', category: 'advisor' },
  { value: '@park', label: '@park', description: 'Anna Park - Director of Cyber Intelligence', category: 'advisor' },
  { value: '@counsel', label: '@counsel', description: 'Michael Chen - White House Counsel', category: 'advisor' },
  { value: '@fema', label: '@fema', description: 'Sarah Martinez - FEMA Administrator', category: 'advisor' },
  { value: '@foreign', label: '@foreign', description: 'Foreign Contact - International Communications', category: 'advisor' },
];

const SLASH_COMMANDS: AutocompleteSuggestion[] = [
  { value: '/intercept', label: '/intercept', description: 'Authorize missile intercept', category: 'military' },
  { value: '/defcon 1', label: '/defcon 1', description: 'Set DEFCON level to 1', category: 'military' },
  { value: '/strike', label: '/strike', description: 'Conventional strike (requires target)', category: 'military' },
  { value: '/thaad', label: '/thaad', description: 'Deploy THAAD missile defense', category: 'military' },
  { value: '/nuke', label: '/nuke', description: 'Nuclear retaliation (requires target + code)', category: 'nuclear' },
  { value: '/hotline russia', label: '/hotline russia', description: 'Open hotline to Russia', category: 'diplomatic' },
  { value: '/hotline china', label: '/hotline china', description: 'Open hotline to China', category: 'diplomatic' },
  { value: '/alert', label: '/alert', description: 'Warn the public', category: 'domestic' },
  { value: '/evacuate', label: '/evacuate', description: 'Order evacuation', category: 'domestic' },
  { value: '/cog', label: '/cog', description: 'Activate Continuity of Government', category: 'domestic' },
  { value: '/cabinet', label: '/cabinet', description: 'Consult cabinet members', category: 'domestic' },
];

export function ChatInput({ onSendMessage, advisors, disabled }: ChatInputProps) {
  const [message, setMessage] = useState('');
  const [showParticipants, setShowParticipants] = useState(false);
  const [autocomplete, setAutocomplete] = useState<{
    active: boolean;
    suggestions: AutocompleteSuggestion[];
    selectedIndex: number;
    trigger: '@' | '/' | null;
    queryStart: number;
  }>({
    active: false,
    suggestions: [],
    selectedIndex: 0,
    trigger: null,
    queryStart: 0,
  });

  const inputRef = useRef<HTMLInputElement>(null);

  const advisorCount = Object.keys(advisors).length;
  const participantCount = advisorCount + 1; // +1 for player

  // Update autocomplete suggestions based on input
  useEffect(() => {
    const input = message;
    const cursorPos = inputRef.current?.selectionStart ?? input.length;

    // Find trigger character before cursor
    let triggerPos = -1;
    let trigger: '@' | '/' | null = null;

    // Look backwards from cursor to find @ or /
    for (let i = cursorPos - 1; i >= 0; i--) {
      const char = input[i];
      if (char === '@' || char === '/') {
        // Check if it's at start or preceded by whitespace
        if (i === 0 || /\s/.test(input[i - 1])) {
          triggerPos = i;
          trigger = char as '@' | '/';
          break;
        }
      }
      // Stop if we hit whitespace
      if (/\s/.test(char)) {
        break;
      }
    }

    if (triggerPos !== -1 && trigger) {
      const query = input.substring(triggerPos + 1, cursorPos).toLowerCase();
      const allSuggestions = trigger === '@' ? ADVISOR_SUGGESTIONS : SLASH_COMMANDS;
      const filtered = allSuggestions.filter((s) =>
        s.value.toLowerCase().includes(trigger + query)
      );

      setAutocomplete({
        active: filtered.length > 0,
        suggestions: filtered,
        selectedIndex: 0,
        trigger,
        queryStart: triggerPos,
      });
    } else {
      setAutocomplete((prev) => ({ ...prev, active: false }));
    }
  }, [message]);

  const handleAutocompleteSelect = (suggestion: AutocompleteSuggestion) => {
    const cursorPos = inputRef.current?.selectionStart ?? message.length;
    const before = message.substring(0, autocomplete.queryStart);
    const after = message.substring(cursorPos);

    setMessage(before + suggestion.value + ' ' + after);
    setAutocomplete((prev) => ({ ...prev, active: false }));

    // Focus input and move cursor after insertion
    setTimeout(() => {
      if (inputRef.current) {
        const newCursorPos = before.length + suggestion.value.length + 1;
        inputRef.current.focus();
        inputRef.current.setSelectionRange(newCursorPos, newCursorPos);
      }
    }, 0);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!autocomplete.active) return;

    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        setAutocomplete((prev) => ({
          ...prev,
          selectedIndex: Math.min(prev.selectedIndex + 1, prev.suggestions.length - 1),
        }));
        break;
      case 'ArrowUp':
        e.preventDefault();
        setAutocomplete((prev) => ({
          ...prev,
          selectedIndex: Math.max(prev.selectedIndex - 1, 0),
        }));
        break;
      case 'Enter':
        if (autocomplete.suggestions.length > 0) {
          e.preventDefault();
          handleAutocompleteSelect(autocomplete.suggestions[autocomplete.selectedIndex]);
        }
        break;
      case 'Escape':
        e.preventDefault();
        setAutocomplete((prev) => ({ ...prev, active: false }));
        break;
      case 'Tab':
        if (autocomplete.suggestions.length > 0) {
          e.preventDefault();
          handleAutocompleteSelect(autocomplete.suggestions[autocomplete.selectedIndex]);
        }
        break;
    }
  };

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
      <div className="border-t border-slate-700 bg-slate-900 p-4 relative">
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
        <form onSubmit={handleSubmit} className="flex gap-2 relative">
          <div className="flex-1 relative">
            <input
              ref={inputRef}
              type="text"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Enter orders or questions for your advisors..."
              disabled={disabled}
              className="w-full bg-slate-800 text-white rounded-lg px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-50 disabled:cursor-not-allowed placeholder:text-slate-500"
            />
            {/* Autocomplete dropdown */}
            {autocomplete.active && (
              <Autocomplete
                suggestions={autocomplete.suggestions}
                selectedIndex={autocomplete.selectedIndex}
                onSelect={handleAutocompleteSelect}
                position={{ top: 60, left: 0 }}
              />
            )}
          </div>
          <button
            type="submit"
            disabled={disabled || !message.trim()}
            className="bg-blue-600 hover:bg-blue-700 text-white px-6 py-3 rounded-lg font-medium text-sm transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Send
          </button>
        </form>

        {/* Autocomplete hint */}
        {!autocomplete.active && (
          <div className="mt-2 text-xs text-slate-500 font-mono">
            💡 Type <span className="text-cyan-400">@</span> for advisors or <span className="text-cyan-400">/</span> for commands
          </div>
        )}
      </div>

      {/* Participants Modal */}
      {showParticipants && (
        <ParticipantsModal advisors={advisors} onClose={() => setShowParticipants(false)} />
      )}
    </>
  );
}
