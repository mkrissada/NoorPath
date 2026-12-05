import { ArrowUp } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { shouldShowScrollToTop } from '../../lib/readingScroll';

interface ScrollToTopButtonProps {
  bottomOffsetClass: string;
  hidden?: boolean;
  resetKey?: string;
  onBeforeScrollTop?: () => void;
}

export function ScrollToTopButton({
  bottomOffsetClass,
  hidden = false,
  resetKey,
  onBeforeScrollTop,
}: ScrollToTopButtonProps) {
  const [visible, setVisible] = useState(false);
  const rafIdRef = useRef<number | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const evaluate = () => {
      rafIdRef.current = null;
      const y = window.scrollY || window.pageYOffset || 0;
      const next = shouldShowScrollToTop(y, window.innerHeight);
      setVisible((prev) => (prev === next ? prev : next));
    };

    const scheduleEvaluate = () => {
      if (rafIdRef.current === null) {
        rafIdRef.current = window.requestAnimationFrame(evaluate);
      }
    };

    evaluate();
    window.addEventListener('scroll', scheduleEvaluate, { passive: true });
    window.addEventListener('resize', scheduleEvaluate, { passive: true });

    return () => {
      window.removeEventListener('scroll', scheduleEvaluate);
      window.removeEventListener('resize', scheduleEvaluate);
      if (rafIdRef.current !== null) {
        window.cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
    };
  }, [resetKey]);

  const show = visible && !hidden;

  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onBeforeScrollTop?.();
        if (typeof window !== 'undefined') {
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
      }}
      aria-label="กลับด้านบน"
      title="กลับด้านบน"
      aria-hidden={!show}
      tabIndex={show ? 0 : -1}
      className={`fixed right-3 sm:right-5 z-30 inline-flex min-h-[42px] items-center gap-1.5 rounded-full border border-[var(--border-color)] bg-[var(--bg-surface)]/95 px-3.5 py-2 text-[var(--text-primary)] shadow-lg backdrop-blur-md transition-all duration-200 hover:border-[var(--accent)] hover:text-[var(--accent)] active:scale-95 ${bottomOffsetClass} ${
        show
          ? 'translate-y-0 scale-100 opacity-100'
          : 'pointer-events-none translate-y-2 scale-95 opacity-0'
      }`}
    >
      <ArrowUp className="h-4 w-4 shrink-0 text-[var(--accent)]" />
      <span className="hidden sm:inline text-xs font-semibold">กลับด้านบน</span>
    </button>
  );
}
