import { useEffect, useRef, useState } from 'react';
import { ChatMessage } from '../../shared/types/api';
import { TypingIndicator } from './TypingIndicator';

interface ChatFeedProps {
  messages: ChatMessage[];
  isTyping?: boolean;
}

export function ChatFeed({ messages, isTyping }: ChatFeedProps) {
  const bottomRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const prevMessageCountRef = useRef(messages.length);
  const [currentTime, setCurrentTime] = useState(Date.now());

  // Update current time every 100ms to reveal staggered messages
  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentTime(Date.now());
    }, 100);
    return () => clearInterval(timer);
  }, []);

  // Filter messages to only show those whose timestamp has arrived
  const visibleMessages = messages.filter((msg) => msg.timestamp <= currentTime);

  // Auto-scroll to bottom only when new messages arrive AND user is already near bottom
  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container || !bottomRef.current) return;

    // Check if this is a new message (not just a state update)
    const isNewMessage = visibleMessages.length > prevMessageCountRef.current;
    prevMessageCountRef.current = visibleMessages.length;

    if (!isNewMessage) return;

    // Check if user is already near the bottom (within 100px threshold)
    const { scrollTop, scrollHeight, clientHeight } = container;
    const distanceFromBottom = scrollHeight - scrollTop - clientHeight;
    const isNearBottom = distanceFromBottom < 100;

    // Only auto-scroll if user is near bottom
    if (isNearBottom) {
      bottomRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [visibleMessages]);

  const getHotlineBorderColor = (country?: 'Russia' | 'China' | 'DPRK') => {
    if (!country) return '';
    const colors = {
      Russia: '#dc2626', // red-600
      China: '#eab308', // yellow-500
      DPRK: '#1e3a8a', // blue-900
    };
    return colors[country];
  };

  const getHotlineFlag = (country?: 'Russia' | 'China' | 'DPRK') => {
    if (!country) return '';
    const flags = {
      Russia: '🇷🇺',
      China: '🇨🇳',
      DPRK: '🇰🇵',
    };
    return flags[country];
  };

  const getRoleStyles = (message: ChatMessage) => {
    const { role, from, isHotlineMessage, hotlineCountry } = message;

    if (role === 'player') {
      return {
        containerClass: 'justify-end',
        bubbleClass: isHotlineMessage
          ? 'bg-blue-600 text-white border-l-4'
          : 'bg-blue-600 text-white',
        label: isHotlineMessage ? `You ${getHotlineFlag(hotlineCountry)}` : 'You',
        borderColor: isHotlineMessage ? getHotlineBorderColor(hotlineCountry) : undefined,
      };
    }

    if (role === 'advisor') {
      const advisorNames: Record<string, string> = {
        walker: 'Capt. Walker',
        baerington: 'Baerington',
        brady: 'Gen. Brady',
        secdef: 'SecDef Hayes',
        park: 'Dir. Park',
        counsel: 'Counsel Chen',
        fema: 'FEMA Martinez',
        foreign: 'Foreign Contact',
      };
      return {
        containerClass: 'justify-start',
        bubbleClass: isHotlineMessage
          ? 'bg-slate-700 text-slate-100 border-l-4'
          : 'bg-slate-700 text-slate-100',
        label: isHotlineMessage
          ? `${getHotlineFlag(hotlineCountry)} ${advisorNames[from || ''] || 'Advisor'}`
          : advisorNames[from || ''] || 'Advisor',
        borderColor: isHotlineMessage ? getHotlineBorderColor(hotlineCountry) : undefined,
      };
    }

    // System messages
    return {
      containerClass: 'justify-center',
      bubbleClass: 'bg-red-900/40 text-red-300 border border-red-700',
      label: 'SYSTEM',
      borderColor: undefined,
    };
  };

  return (
    <div ref={scrollContainerRef} className="flex-1 overflow-y-auto p-4 space-y-4">
      {visibleMessages.map((message) => {
        const styles = getRoleStyles(message);

        return (
          <div key={message.id} className={`flex ${styles.containerClass} animate-fade-in`}>
            <div
              className={`max-w-[85%] md:max-w-[70%] rounded-lg px-4 py-3 ${styles.bubbleClass}`}
              style={styles.borderColor ? { borderLeftColor: styles.borderColor } : undefined}
            >
              {/* Header with role and time */}
              <div className="flex items-center gap-2 mb-1">
                <span className="text-xs font-semibold opacity-90">{styles.label}</span>
                {message.tMinus !== undefined && (
                  <span className="text-xs opacity-60 font-mono">
                    T-{Math.floor(message.tMinus / 60)}:
                    {(message.tMinus % 60).toString().padStart(2, '0')}
                  </span>
                )}
              </div>

              {/* Message content */}
              <div className="text-sm leading-relaxed whitespace-pre-wrap">{message.content}</div>
            </div>
          </div>
        );
      })}

      {/* Typing indicator */}
      {isTyping && <TypingIndicator />}

      <div ref={bottomRef} />
    </div>
  );
}
