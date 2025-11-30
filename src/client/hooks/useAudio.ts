import { useEffect, useRef, useState } from 'react';

export const useAudio = () => {
  const [isMuted, setIsMuted] = useState(false);
  const [audioInitialized, setAudioInitialized] = useState(false);
  const themeAudioRef = useRef<HTMLAudioElement | null>(null);
  const notificationAudioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    // Initialize audio elements
    themeAudioRef.current = new Audio('/theme.mp3');
    themeAudioRef.current.loop = true;
    themeAudioRef.current.volume = 0.3;

    notificationAudioRef.current = new Audio('/notification.mp3');
    notificationAudioRef.current.volume = 0.5;

    // Start audio on first user click anywhere
    const startAudioOnInteraction = async () => {
      if (!audioInitialized && themeAudioRef.current && !isMuted) {
        try {
          await themeAudioRef.current.play();
          setAudioInitialized(true);
          // Remove listener after first successful play
          document.removeEventListener('click', startAudioOnInteraction);
        } catch (error) {
          console.log('Audio play failed:', error);
        }
      }
    };

    document.addEventListener('click', startAudioOnInteraction);

    return () => {
      document.removeEventListener('click', startAudioOnInteraction);
      if (themeAudioRef.current) {
        themeAudioRef.current.pause();
        themeAudioRef.current = null;
      }
      if (notificationAudioRef.current) {
        notificationAudioRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    // Update mute status for all audio
    if (themeAudioRef.current) {
      themeAudioRef.current.muted = isMuted;
    }
    if (notificationAudioRef.current) {
      notificationAudioRef.current.muted = isMuted;
    }
  }, [isMuted]);

  const playNotification = () => {
    if (notificationAudioRef.current && !isMuted) {
      notificationAudioRef.current.currentTime = 0;
      notificationAudioRef.current.play().catch(() => {
        // Ignore errors
      });
    }
  };

  const toggleMute = () => {
    setIsMuted((prev) => !prev);
  };

  return { isMuted, toggleMute, playNotification };
};
