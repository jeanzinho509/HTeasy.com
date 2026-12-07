import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { api } from '../lib/api';
import type { PaymentMethodsResponse } from '../types';

export type DisplayCurrencyMode = 'BOTH' | 'USD' | 'HTG';

export const CURRENCY_MODE_STORAGE_KEY = '@hteasy:currencyMode';
const DEFAULT_HTG_RATE = 132;

interface CurrencyContextValue {
  mode: DisplayCurrencyMode;
  setMode: (mode: DisplayCurrencyMode) => void;
  htgRate: number;
}

const DEFAULT_VALUE: CurrencyContextValue = {
  mode: 'BOTH',
  setMode: () => {},
  htgRate: DEFAULT_HTG_RATE,
};

const CurrencyContext = createContext<CurrencyContextValue>(DEFAULT_VALUE);

function getInitialMode(): DisplayCurrencyMode {
  if (typeof window === 'undefined') return 'BOTH';
  try {
    const saved = window.localStorage.getItem(CURRENCY_MODE_STORAGE_KEY);
    if (saved === 'BOTH' || saved === 'USD' || saved === 'HTG') {
      return saved;
    }
  } catch {
    // Fallback para BOTH
  }
  return 'BOTH';
}

export function CurrencyProvider({ children }: { children: ReactNode }) {
  const [mode, setModeState] = useState<DisplayCurrencyMode>(getInitialMode);
  const [htgRate, setHtgRate] = useState<number>(DEFAULT_HTG_RATE);

  useEffect(() => {
    let cancelled = false;
    api
      .get<PaymentMethodsResponse>('/payments/methods')
      .then((res) => {
        if (!cancelled && res.data.htgExchangeRate > 0) {
          setHtgRate(res.data.htgExchangeRate);
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, []);

  function setMode(nextMode: DisplayCurrencyMode) {
    setModeState(nextMode);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(CURRENCY_MODE_STORAGE_KEY, nextMode);
      } catch {
        // Ignora erro de storage bloqueado
      }
    }
  }

  return (
    <CurrencyContext.Provider value={{ mode, setMode, htgRate }}>
      {children}
    </CurrencyContext.Provider>
  );
}

export function useCurrency() {
  return useContext(CurrencyContext);
}