import { useState, useRef, useEffect } from 'react';
import { HotlineDialogue } from '../../shared/types/api';
import { TypingIndicator } from './TypingIndicator';

interface HotlinePanelProps {
  sessionId: string;
  activeHotlines: HotlineDialogue[];
  tMinusSeconds: number;
  onClose: () => void;
}

const COUNTRY_COLORS: Record<string, string> = {
  // Adversaries
  Russia: '#dc2626', // red-600
  China: '#eab308', // yellow-500
  DPRK: '#1e3a8a', // blue-900
  // Five Eyes Allies
  UK: '#0ea5e9', // sky-500
  Canada: '#ef4444', // red-500
  Australia: '#fbbf24', // amber-400
  NewZealand: '#06b6d4', // cyan-500
  // Other Allies
  France: '#3b82f6', // blue-500
  NATO: '#6366f1', // indigo-500
  Israel: '#8b5cf6', // violet-500
  Japan: '#ec4899', // pink-500
  SouthKorea: '#10b981', // emerald-500
};

const COUNTRY_FLAGS: Record<string, string> = {
  // Adversaries
  Russia: '🇷🇺',
  China: '🇨🇳',
  DPRK: '🇰🇵',
  // Five Eyes Allies
  UK: '🇬🇧',
  Canada: '🇨🇦',
  Australia: '🇦🇺',
  NewZealand: '🇳🇿',
  // Other Allies
  France: '🇫🇷',
  NATO: '🏳️',
  Israel: '🇮🇱',
  Japan: '🇯🇵',
  SouthKorea: '🇰🇷',
};

export function HotlinePanel({ sessionId, activeHotlines, tMinusSeconds, onClose }: HotlinePanelProps) {
  const [selectedCountry, setSelectedCountry] = useState<HotlineDialogue['country']>(
    activeHotlines[0]?.country || 'Russia'
  );
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [isTyping, setIsTyping] = useState<Record<string, boolean>>({});
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const previousMessageCountRef = useRef<Record<string, number>>({});

  // Tab scrolling state
  const tabsContainerRef = useRef<HTMLDivElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  // Helper to check if currently waiting for a response from the selected country
  const isWaitingForResponse = isTyping[selectedCountry] || false;

  const selectedHotline = activeHotlines.find((h) => h.country === selectedCountry);

  // Check if tabs overflow and update scroll button visibility
  const updateScrollButtons = () => {
    const container = tabsContainerRef.current;
    if (!container) return;

    const { scrollLeft, scrollWidth, clientWidth } = container;
    setCanScrollLeft(scrollLeft > 0);
    setCanScrollRight(scrollLeft + clientWidth < scrollWidth - 1); // -1 for rounding
  };

  // Update scroll buttons on mount, resize, and hotline changes
  useEffect(() => {
    updateScrollButtons();

    const container = tabsContainerRef.current;
    if (container) {
      container.addEventListener('scroll', updateScrollButtons);
    }

    window.addEventListener('resize', updateScrollButtons);

    return () => {
      if (container) {
        container.removeEventListener('scroll', updateScrollButtons);
      }
      window.removeEventListener('resize', updateScrollButtons);
    };
  }, [activeHotlines.length]);

  // Scroll tabs left/right
  const scrollTabs = (direction: 'left' | 'right') => {
    const container = tabsContainerRef.current;
    if (!container) return;

    const scrollAmount = 150; // pixels to scroll
    container.scrollBy({
      left: direction === 'left' ? -scrollAmount : scrollAmount,
      behavior: 'smooth',
    });
  };

  // Track message count changes to detect new responses and hide typing indicator
  useEffect(() => {
    if (!selectedHotline) return;

    const currentCount = selectedHotline.messages.length;
    const previousCount = previousMessageCountRef.current[selectedCountry] || 0;

    // If message count increased and we were expecting a response, hide typing indicator
    if (currentCount > previousCount && isWaitingForResponse) {
      // Check if the last message is from foreign (a response)
      const lastMessage = selectedHotline.messages[currentCount - 1];
      if (lastMessage?.role === 'foreign') {
        setIsTyping((prev) => ({ ...prev, [selectedCountry]: false }));
      }
    }

    previousMessageCountRef.current[selectedCountry] = currentCount;
  }, [selectedHotline?.messages.length, selectedCountry, isWaitingForResponse]);

  // Fallback: clear typing indicator after 10 seconds if no response received
  useEffect(() => {
    if (!isWaitingForResponse) return;

    const countryToClean = selectedCountry; // Capture current country for cleanup
    const timeout = setTimeout(() => {
      console.log(`[HOTLINE] Timeout - clearing typing indicator for ${countryToClean} after 10 seconds`);
      setIsTyping((prev) => ({ ...prev, [countryToClean]: false }));
    }, 10000);

    return () => clearTimeout(timeout);
  }, [isWaitingForResponse, selectedCountry]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [selectedHotline?.messages.length, isWaitingForResponse]);

  const sendMessage = async () => {
    if (!message.trim() || sending || isWaitingForResponse) return; // Prevent sending while waiting for response from this country

    setSending(true);
    setResult(null);

    const targetCountry = selectedCountry; // Capture for async callback

    try {
      const response = await fetch('/api/game/hotline/message', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId,
          country: targetCountry,
          message: message.trim(),
        }),
      });

      const data = await response.json();

      if (data.success) {
        setMessage('');
        setIsTyping((prev) => ({ ...prev, [targetCountry]: true })); // Show typing indicator for this country only
      } else {
        setResult(data.message || 'Failed to send message');
      }
    } catch (error) {
      setResult('Error sending message');
      console.error('[HOTLINE] Send error:', error);
    } finally {
      setSending(false);
      setTimeout(() => setResult(null), 3000);
    }
  };

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  if (activeHotlines.length === 0) {
    return (
      <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center">
        <div className="bg-gray-900 border border-gray-700 rounded-lg p-8 max-w-md">
          <h2 className="text-xl font-bold mb-4 text-red-500">No Active Hotlines</h2>
          <p className="text-gray-300 mb-4">No international hotlines are currently open.</p>
          <button
            onClick={onClose}
            className="px-4 py-2 bg-gray-700 hover:bg-gray-600 rounded text-white"
          >
            Close
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center md:p-4">
      <div className="bg-gray-900 border border-gray-700 md:rounded-lg w-full md:max-w-4xl h-full md:h-[80vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-gray-700">
          <h2 className="text-xl font-bold text-red-500">Hotlines</h2>
          <button
            onClick={onClose}
            className="px-4 py-2 bg-gray-700 hover:bg-gray-600 rounded text-white text-sm"
          >
            Close
          </button>
        </div>

        {/* Tabs with scroll arrows */}
        <div className="relative border-b border-gray-700 bg-gray-800/50">
          {/* Left scroll button */}
          {canScrollLeft && (
            <button
              onClick={() => scrollTabs('left')}
              className="absolute left-0 top-0 bottom-0 z-10 px-2 bg-gradient-to-r from-gray-800 to-transparent hover:from-gray-700 flex items-center"
              aria-label="Scroll left"
            >
              <svg className="w-5 h-5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
              </svg>
            </button>
          )}

          {/* Scrollable tabs container */}
          <div
            ref={tabsContainerRef}
            className="flex gap-2 p-4 overflow-x-auto flex-nowrap scrollbar-hide"
            style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
          >
            {activeHotlines.map((hotline) => (
              <button
                key={hotline.country}
                onClick={() => setSelectedCountry(hotline.country)}
                className={`px-4 py-2 rounded transition-colors flex-shrink-0 ${
                  selectedCountry === hotline.country
                    ? 'bg-gray-700 text-white border-2'
                    : 'bg-gray-800 text-gray-400 hover:bg-gray-700 border-2 border-transparent'
                }`}
                style={{
                  borderColor:
                    selectedCountry === hotline.country ? (COUNTRY_COLORS[hotline.country] || '#6b7280') : 'transparent',
                }}
              >
                <span className="mr-2">{COUNTRY_FLAGS[hotline.country] || '🌍'}</span>
                {hotline.country}
                {hotline.messages.length > 0 && (
                  <span className="ml-2 text-xs bg-gray-600 px-2 py-0.5 rounded">
                    {hotline.messages.length}
                  </span>
                )}
              </button>
            ))}
          </div>

          {/* Right scroll button */}
          {canScrollRight && (
            <button
              onClick={() => scrollTabs('right')}
              className="absolute right-0 top-0 bottom-0 z-10 px-2 bg-gradient-to-l from-gray-800 to-transparent hover:from-gray-700 flex items-center"
              aria-label="Scroll right"
            >
              <svg className="w-5 h-5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
              </svg>
            </button>
          )}
        </div>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {selectedHotline?.messages.length === 0 ? (
            <div className="text-center text-gray-500 mt-8">
              <p>Hotline established with {selectedCountry}</p>
              <p className="text-sm mt-2">Type a message to begin communication</p>
            </div>
          ) : (
            selectedHotline?.messages.map((msg) => (
              <div
                key={msg.id}
                className={`p-3 rounded-lg ${
                  msg.role === 'player'
                    ? 'bg-blue-900/30 border-l-4 border-blue-500 ml-8'
                    : 'bg-gray-800/50 border-l-4 mr-8'
                }`}
                style={{
                  borderLeftColor: msg.role === 'foreign' ? (COUNTRY_COLORS[selectedCountry] || '#6b7280') : undefined,
                }}
              >
                <div className="flex items-center justify-between mb-1">
                  <span className="text-xs font-semibold text-gray-400">
                    {msg.role === 'player' ? 'YOU (POTUS)' : `${selectedCountry} REPRESENTATIVE`}
                  </span>
                  <span className="text-xs text-gray-500">
                    T-{Math.floor(msg.tMinus / 60)}:{String(msg.tMinus % 60).padStart(2, '0')}
                  </span>
                </div>
                <p className="text-gray-200 text-sm whitespace-pre-wrap">{msg.content}</p>
              </div>
            ))
          )}
          {isWaitingForResponse && <TypingIndicator />}
          <div ref={messagesEndRef} />
        </div>

        {/* Input */}
        <div className="p-4 border-t border-gray-700 bg-gray-800/50">
          {result && (
            <div
              className={`mb-2 text-sm p-2 rounded ${
                result.includes('sent') ? 'bg-green-900/30 text-green-400' : 'bg-red-900/30 text-red-400'
              }`}
            >
              {result}
            </div>
          )}
          <div className="flex gap-2 items-end">
            <input
              type="text"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              onKeyPress={handleKeyPress}
              placeholder={`Type message to ${selectedCountry}...`}
              className="flex-1 bg-gray-800 border border-gray-700 rounded px-4 py-3 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-gray-600 disabled:opacity-50 disabled:cursor-not-allowed"
              disabled={sending || isWaitingForResponse}
            />
            <button
              onClick={sendMessage}
              disabled={!message.trim() || sending || isWaitingForResponse}
              className="px-6 py-3 bg-blue-600 hover:bg-blue-700 disabled:bg-gray-700 disabled:text-gray-500 rounded text-white font-semibold transition-colors text-sm"
              style={{
                backgroundColor: message.trim() && !sending && !isWaitingForResponse ? (COUNTRY_COLORS[selectedCountry] || '#2563eb') : undefined,
              }}
            >
              {sending ? 'Sending...' : isWaitingForResponse ? 'Awaiting reply...' : `Send`}
            </button>
          </div>
          <p className="text-xs text-gray-500 mt-2">
            Messages sent here are visible to your advisors but private from other nations
          </p>
        </div>
      </div>
    </div>
  );
}
