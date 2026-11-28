import { useCallback, useEffect, useRef, useState } from 'react';

export function useSplitPaneDrag() {
  const workspaceRef = useRef<HTMLDivElement | null>(null);
  const [customDeckPct, setCustomDeckPct] = useState<number | null>(null);
  const [isDraggingSplit, setIsDraggingSplit] = useState(false);

  const updateFromClientY = useCallback((clientY: number) => {
    const el = workspaceRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.height <= 0) return;
    const rawPct = ((rect.bottom - clientY) / rect.height) * 100;
    const clamped = Math.round(Math.max(14, Math.min(88, rawPct)) * 10) / 10;
    setCustomDeckPct(clamped);
  }, []);

  const handleSplitPointerDown = useCallback(
    (e: React.PointerEvent) => {
      // Only start drag from primary button / touch on the bar itself or grip
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      e.preventDefault();
      setIsDraggingSplit(true);
      updateFromClientY(e.clientY);
    },
    [updateFromClientY]
  );

  useEffect(() => {
    if (!isDraggingSplit) return;
    const onMove = (e: PointerEvent) => {
      updateFromClientY(e.clientY);
    };
    const onUp = () => {
      setIsDraggingSplit(false);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [isDraggingSplit, updateFromClientY]);

  return {
    workspaceRef,
    customDeckPct,
    setCustomDeckPct,
    isDraggingSplit,
    handleSplitPointerDown,
  };
}
