import { useCallback, useRef } from 'react';
import { AccessibilityInfo, Animated } from 'react-native';

/**
 * Single short horizontal shake animation using native driver (transform only),
 * respecting OS reduce-motion accessibility preferences.
 */
export function useInputShake() {
  const translateX = useRef(new Animated.Value(0)).current;

  const triggerShake = useCallback(() => {
    AccessibilityInfo.isReduceMotionEnabled()
      .then((reduced) => {
        if (reduced) return;
        translateX.setValue(0);
        Animated.sequence([
          Animated.timing(translateX, {
            toValue: -7,
            duration: 55,
            useNativeDriver: true,
          }),
          Animated.timing(translateX, {
            toValue: 6,
            duration: 55,
            useNativeDriver: true,
          }),
          Animated.timing(translateX, {
            toValue: -4,
            duration: 55,
            useNativeDriver: true,
          }),
          Animated.timing(translateX, {
            toValue: 2,
            duration: 55,
            useNativeDriver: true,
          }),
          Animated.timing(translateX, {
            toValue: 0,
            duration: 55,
            useNativeDriver: true,
          }),
        ]).start();
      })
      .catch(() => {});
  }, [translateX]);

  return {
    shakeStyle: { transform: [{ translateX }] },
    triggerShake,
  };
}
