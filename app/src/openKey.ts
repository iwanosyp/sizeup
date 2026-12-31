// Opens "What the icons mean" (IconKey.tsx) from anywhere: the last line of every map's layers, and
// Sources and about (D95, U17). Null where nothing gives it a page, as in a test of one screen.
import { createContext, useContext } from 'react';

const Open = createContext<(() => void) | null>(null);
export const OpenKeyProvider = Open.Provider;
export const useOpenKey = () => useContext(Open);
