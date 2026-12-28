import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Triggers a single short horizontal shake on invalid password or 6-digit OTP input.
 * The CSS animation uses transform only and automatically disables itself under prefers-reduced-motion.
 */
export function useInputShake(durationMs = 340) {
  const [shaking, setShaking] = useState(false);
  const timerRef = useRef<number | null>(null);

  const triggerShake = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }

    setShaking(false);
    window.requestAnimationFrame(() => {
      setShaking(true);
      timerRef.current = window.setTimeout(() => {
        setShaking(false);
        timerRef.current = null;
      }, durationMs);
    });
  }, [durationMs]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  return { shaking, triggerShake };
}
