import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { api } from '../lib/api';
import type { PaymentMethodsResponse } from '../types';

export type DisplayCurrencyMode = 'BOTH' | 'USD' | 'HTG';

const CURRENCY_MODE_STORAGE_KEY = '@hteasy:currencyMode';
const DEFAULT_HTG_RATE = 132;

interface CurrencyContextValue {
  mode: DisplayCurrencyMode;
  setMode: (mode: DisplayCurrencyMode) => Promise<void>;
  htgRate: number;
}

const CurrencyContext = createContext<CurrencyContextValue>({
  mode: 'BOTH',
  setMode: async () => {},
  htgRate: DEFAULT_HTG_RATE,
});

export function CurrencyProvider({ children }: { children: ReactNode }) {
  const [mode, setModeState] = useState<DisplayCurrencyMode>('BOTH');
  const [htgRate, setHtgRate] = useState<number>(DEFAULT_HTG_RATE);

  useEffect(() => {
    let cancelled = false;

    AsyncStorage.getItem(CURRENCY_MODE_STORAGE_KEY)
      .then((saved) => {
        if (
          !cancelled &&
          (saved === 'BOTH' || saved === 'USD' || saved === 'HTG')
        ) {
          setModeState(saved);
        }
      })
      .catch(() => {});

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

  async function setMode(nextMode: DisplayCurrencyMode) {
    setModeState(nextMode);
    try {
      await AsyncStorage.setItem(CURRENCY_MODE_STORAGE_KEY, nextMode);
    } catch {
      // Ignora falha de escrita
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