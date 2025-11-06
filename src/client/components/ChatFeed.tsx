import { useEffect, useRef } from 'react';
import { ChatMessage } from '../../shared/types/api';

interface ChatFeedProps {
  messages: ChatMessage[];
}

export function ChatFeed({ messages }: ChatFeedProps) {
  const bottomRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const prevMessageCountRef = useRef(messages.length);

  // Auto-scroll to bottom only when new messages arrive AND user is already near bottom
  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container || !bottomRef.current) return;

    // Check if this is a new message (not just a state update)
    const isNewMessage = messages.length > prevMessageCountRef.current;
    prevMessageCountRef.current = messages.length;

    if (!isNewMessage) return;

    // Check if user is already near the bottom (within 100px threshold)
    const { scrollTop, scrollHeight, clientHeight } = container;
    const distanceFromBottom = scrollHeight - scrollTop - clientHeight;
    const isNearBottom = distanceFromBottom < 100;

    // Only auto-scroll if user is near bottom
    if (isNearBottom) {
      bottomRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages]);

  const getRoleStyles = (role: ChatMessage['role'], from?: string) => {
    if (role === 'player') {
      return {
        containerClass: 'justify-end',
        bubbleClass: 'bg-blue-600 text-white',
        label: 'You',
      };
    }

    if (role === 'advisor') {
      const advisorNames: Record<string, string> = {
        walker: 'Capt. Walker',
        baerington: 'Baerington',
        brady: 'Gen. Brady',
      };
      return {
        containerClass: 'justify-start',
        bubbleClass: 'bg-slate-700 text-slate-100',
        label: advisorNames[from || ''] || 'Advisor',
      };
    }

    // System messages
    return {
      containerClass: 'justify-center',
      bubbleClass: 'bg-red-900/40 text-red-300 border border-red-700',
      label: 'SYSTEM',
    };
  };

  return (
    <div ref={scrollContainerRef} className="flex-1 overflow-y-auto p-4 space-y-4">
      {messages.map((message) => {
        const styles = getRoleStyles(message.role, message.from);

        return (
          <div key={message.id} className={`flex ${styles.containerClass}`}>
            <div
              className={`max-w-[85%] md:max-w-[70%] rounded-lg px-4 py-3 ${styles.bubbleClass}`}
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
      <div ref={bottomRef} />
    </div>
  );
}
