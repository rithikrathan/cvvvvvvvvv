import { useEffect, useRef } from 'react';

type BackHandler = () => boolean;

const stack: BackHandler[] = [];

export function runBackStack(): boolean {
  for (let i = stack.length - 1; i >= 0; i -= 1) {
    if (stack[i]()) return true;
  }
  return false;
}

export function useBackHandler(active: boolean, handler: BackHandler): void {
  const ref = useRef(handler);
  ref.current = handler;

  useEffect(() => {
    if (!active) return;
    const fn: BackHandler = () => ref.current();
    stack.push(fn);
    return () => {
      const index = stack.lastIndexOf(fn);
      if (index !== -1) stack.splice(index, 1);
    };
  }, [active]);
}
