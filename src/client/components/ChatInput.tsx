import { useState, useRef, useEffect } from 'react';
import { Advisor } from '../../shared/types/api';
import { ParticipantsModal } from './ParticipantsModal';
import { Autocomplete, AutocompleteSuggestion } from './Autocomplete';

interface ChatInputProps {
  onSendMessage: (message: string) => void;
  advisors: Record<string, Advisor>;
  disabled?: boolean;
  value?: string;
  onValueChange?: (value: string) => void;
}

// Define autocomplete suggestions
const ADVISOR_SUGGESTIONS: AutocompleteSuggestion[] = [
  { value: '@walker', label: '@walker', description: 'Lt. Cmdr. Elena Torres - Situation Room Watch Officer', category: 'advisor' },
  { value: '@baerington', label: '@baerington', description: 'Dr. Marcus Sullivan - National Security Advisor', category: 'advisor' },
  { value: '@brady', label: '@brady', description: 'Gen. David Chen - STRATCOM Commander', category: 'advisor' },
  { value: '@secdef', label: '@secdef', description: 'Robert Kimball - Secretary of Defense', category: 'advisor' },
  { value: '@cjcs', label: '@cjcs', description: 'Gen. Patricia Hayes - Chairman of the Joint Chiefs', category: 'advisor' },
  { value: '@dni', label: '@dni', description: 'James Morrison - Director of National Intelligence', category: 'advisor' },
  { value: '@park', label: '@park', description: 'Dr. Yuki Tanaka - Director of Cyber Intelligence', category: 'advisor' },
  { value: '@counsel', label: '@counsel', description: 'Katherine Walsh - White House Counsel', category: 'advisor' },
  { value: '@fema', label: '@fema', description: 'Michael Rivera - FEMA Administrator', category: 'advisor' },
];

const SLASH_COMMANDS: AutocompleteSuggestion[] = [
  { value: '/intercept', label: '/intercept', description: 'Authorize GBI missile intercept', category: 'military' },
  { value: '/defcon', label: '/defcon', description: 'Set DEFCON level (1-5)', category: 'military' },
  { value: '/thaad', label: '/thaad', description: 'Deploy THAAD missile defense', category: 'military' },
  { value: '/nuke', label: '/nuke', description: 'Nuclear strike (+ code + country)', category: 'nuclear' },
  { value: '/abort', label: '/abort', description: 'Abort in-flight nuclear launch', category: 'nuclear' },
  { value: '/recall', label: '/recall', description: 'Recall in-flight conventional strike packages', category: 'military' },
  { value: '/cancel', label: '/cancel', description: 'Cancel pending/in-flight order', category: 'military' },
  { value: '/strike', label: '/strike', description: 'Conventional strike (+ target)', category: 'military' },
  { value: '/hotline', label: '/hotline', description: 'Open hotline (+ country)', category: 'diplomatic' },
  { value: '/naval', label: '/naval', description: 'Request naval asset options', category: 'military' },
  { value: '/intel', label: '/intel', description: 'Request structured decision options', category: 'diplomatic' },
  { value: '/action', label: '/action', description: 'Execute scenario-defined action id', category: 'military' },
  { value: '/alert', label: '/alert', description: 'Issue public warning', category: 'domestic' },
  { value: '/evacuate', label: '/evacuate', description: 'Order city evacuation', category: 'domestic' },
  { value: '/cog', label: '/cog', description: 'Activate Continuity of Government', category: 'domestic' },
  { value: '/cabinet', label: '/cabinet', description: 'Consult cabinet members', category: 'domestic' },
  { value: '/settings', label: '/settings', description: 'View current settings', category: 'settings' },
  { value: '/gender', label: '/gender', description: 'Set salutation (male/female/nonbinary)', category: 'settings' },
];

export function ChatInput({ onSendMessage, advisors, disabled, value, onValueChange }: ChatInputProps) {
  const [internalMessage, setInternalMessage] = useState('');

  // Support both controlled and uncontrolled modes
  const message = value !== undefined ? value : internalMessage;
  const setMessage = (newValue: string) => {
    if (onValueChange) {
      onValueChange(newValue);
    } else {
      setInternalMessage(newValue);
    }
  };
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

  // Only count advisors who are actually in the meeting
  const inMeetingCount = Object.values(advisors).filter(a => a.inMeeting && a.alive).length;
  const participantCount = inMeetingCount + 1; // +1 for player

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
            💡 Type <span className="text-cyan-400">@</span> for advisors, <span className="text-cyan-400">/</span> for commands, or use plain-English orders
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
