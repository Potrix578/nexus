/**
 * Fan-out for PTY output. Kept outside the Zustand store so high-frequency terminal chunks never
 * trigger React renders, and so the xterm registry can subscribe without importing the store.
 */
type TerminalOutputListener = (terminalId: string, data: string) => void;

const listeners = new Set<TerminalOutputListener>();

export function subscribeTerminalOutput(listener: TerminalOutputListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function emitTerminalOutput(terminalId: string, data: string): void {
  listeners.forEach((fn) => fn(terminalId, data));
}
