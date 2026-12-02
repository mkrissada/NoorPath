import { createContext, useContext } from 'react';

interface HeaderSlotContextValue {
  headerSlotEl: HTMLDivElement | null;
  chromeHidden: boolean;
}

export const HeaderSlotContext = createContext<HeaderSlotContextValue>({
  headerSlotEl: null,
  chromeHidden: false,
});

export function useHeaderSlot(): HeaderSlotContextValue {
  return useContext(HeaderSlotContext);
}
