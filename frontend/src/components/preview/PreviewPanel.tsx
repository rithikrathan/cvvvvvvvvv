import {
  Check,
  ChevronLeft,
  Code2,
  Columns2,
  Download,
  FileDown,
  Lock,
  Minus,
  MoreHorizontal,
  Pencil,
  Plus,
  Redo2,
  Scissors,
  Sparkles,
  Undo2,
  X,
} from 'lucide-react';
import {
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useReactToPrint } from 'react-to-print';
import { useCvStore } from '../../store/useCvStore';
import { useBackHandler } from '../../utils/backStack';
import { pageHeightPxForMargin } from '../../utils/cvTemplates';
import { sectionMentionToken } from '../../utils/mentions';
import {
  downloadCvJson,
  downloadPrintableHtml,
  triggerAndroidPrint,
} from '../../utils/pdfExport';
import { CvSheet } from './CvSheet';

const MIN_ZOOM = 0.35;
const MAX_ZOOM = 2.5;
const SHEET_WIDTH = 794;
const SWIPE_COMMIT_PX = 48;

function clampZoom(value: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round(value * 100) / 100));
}

function useIsMobile(): boolean {
  const [mobile, setMobile] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(max-width: 1023px)').matches : false
  );
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 1023px)');
    const onChange = () => setMobile(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  return mobile;
}

interface DragState {
  pointerId: number;
  startX: number;
  startY: number;
  lastX: number;
  lastTime: number;
  velocity: number;
  mode: 'open' | 'close';
  axis: null | 'x' | 'y';
  moved: boolean;
}

export function PreviewPanel() {
  const cv = useCvStore((s) => s.cv);
  const pageMode = useCvStore((s) => s.pageMode);
  const setPageMode = useCvStore((s) => s.setPageMode);
  const previewZoom = useCvStore((s) => s.previewZoom);
  const setPreviewZoom = useCvStore((s) => s.setPreviewZoom);
  const sheetHeight = useCvStore((s) => s.sheetHeight);
  const isOverflowing = useCvStore((s) => s.isOverflowing);
  const atsReport = useCvStore((s) => s.atsReport);
  const history = useCvStore((s) => s.history);
  const future = useCvStore((s) => s.future);
  const undo = useCvStore((s) => s.undo);
  const redo = useCvStore((s) => s.redo);
  const selectedId = useCvStore((s) => s.selectedPreviewSectionId);
  const setSelectedId = useCvStore((s) => s.setSelectedPreviewSectionId);
  const jumpToSection = useCvStore((s) => s.jumpToSection);
  const updateSectionLayout = useCvStore((s) => s.updateSectionLayout);
  const appendAiMention = useCvStore((s) => s.appendAiMention);
  const previewSheetOpen = useCvStore((s) => s.previewSheetOpen);
  const setPreviewSheetOpen = useCvStore((s) => s.setPreviewSheetOpen);
  const marginMm = useCvStore((s) => s.settings?.cvDensity?.marginMm ?? 10);
  const chatMessages = useCvStore((s) => s.chatMessages);
  const previewViewMode = useCvStore((s) => s.previewViewMode);
  const setPreviewViewMode = useCvStore((s) => s.setPreviewViewMode);
  const activeDiffMessageId = useCvStore((s) => s.activeDiffMessageId);
  const setActiveDiffMessageId = useCvStore((s) => s.setActiveDiffMessageId);
  const acceptAllChat = useCvStore((s) => s.acceptAllChat);
  const rejectAllChat = useCvStore((s) => s.rejectAllChat);

  const isMobile = useIsMobile();
  const sheetRef = useRef<HTMLElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const exportMenuRef = useRef<HTMLDivElement>(null);
  const [fitScale, setFitScale] = useState(0.6);
  const fitScaleRef = useRef(fitScale);
  useEffect(() => {
    fitScaleRef.current = fitScale;
  }, [fitScale]);

  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [dragMode, setDragMode] = useState<'open' | 'close' | null>(null);
  const [dragOffset, setDragOffset] = useState(0);
  const dragState = useRef<DragState | null>(null);
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchRef = useRef<{ distance: number; startScale: number } | null>(null);
  const lastTapRef = useRef<{ time: number; x: number; y: number }>({ time: 0, x: 0, y: 0 });
  const previewHistoryTokenRef = useRef<string | null>(null);
  const previewHistoryIgnoreUntilRef = useRef(0);

  const docTitle = `${cv.header.full_name.replace(/\s+/g, '_')}_Resume`;
  const handlePrint = useReactToPrint({
    contentRef: sheetRef,
    documentTitle: docTitle,
  });

  const handleExportPdf = () => {
    if (triggerAndroidPrint(docTitle)) return;
    handlePrint();
  };

  // Back always closes Preview without changing the active tab or CV.
  // Registered before the export menu so the menu still closes first when both are open.
  useBackHandler(previewSheetOpen, () => {
    setPreviewSheetOpen(false);
    return true;
  });

  // Push a history sentinel while Preview is open so browser Back closes it
  // instead of navigating away; programmatic closes remove only that sentinel.
  useEffect(() => {
    if (!previewSheetOpen) return;
    const token = `cv-preview-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    previewHistoryTokenRef.current = token;
    try {
      const currentState =
        window.history.state && typeof window.history.state === 'object'
          ? window.history.state
          : {};
      window.history.pushState(
        { ...currentState, __cvPreviewSheet: token },
        '',
        window.location.href
      );
    } catch {
      previewHistoryTokenRef.current = null;
      return;
    }

    const onPopState = () => {
      if (performance.now() < previewHistoryIgnoreUntilRef.current) return;
      if (previewHistoryTokenRef.current !== token) return;
      previewHistoryTokenRef.current = null;
      setPreviewSheetOpen(false);
    };
    window.addEventListener('popstate', onPopState);

    return () => {
      window.removeEventListener('popstate', onPopState);
      if (previewHistoryTokenRef.current !== token) return;
      previewHistoryTokenRef.current = null;
      const currentState = window.history.state;
      if (
        currentState &&
        typeof currentState === 'object' &&
        currentState.__cvPreviewSheet === token
      ) {
        previewHistoryIgnoreUntilRef.current = performance.now() + 250;
        window.history.back();
      }
    };
  }, [previewSheetOpen, setPreviewSheetOpen]);

  useBackHandler(exportMenuOpen, () => {
    setExportMenuOpen(false);
    return true;
  });

  useEffect(() => {
    if (!exportMenuOpen) return;
    const onDown = (e: PointerEvent) => {
      if (
        exportMenuRef.current &&
        !exportMenuRef.current.contains(e.target as Node)
      ) {
        setExportMenuOpen(false);
      }
    };
    window.addEventListener('pointerdown', onDown);
    return () => window.removeEventListener('pointerdown', onDown);
  }, [exportMenuOpen]);

  const activeDiffMessage = useMemo(() => {
    if (activeDiffMessageId) {
      const explicit = chatMessages.find(
        (m) => m.id === activeDiffMessageId && m.diffs && m.diffs.length > 0
      );
      if (explicit) return explicit;
    }
    for (let i = chatMessages.length - 1; i >= 0; i -= 1) {
      const m = chatMessages[i];
      if (m.diffs && m.diffs.some((d) => d.status === 'pending')) {
        return m;
      }
    }
    return null;
  }, [activeDiffMessageId, chatMessages]);

  const hasDiffProposal = Boolean(activeDiffMessage);
  const isDiffMode = hasDiffProposal && previewViewMode === 'diff';
  const pendingDiffCount = activeDiffMessage?.diffs
    ? activeDiffMessage.diffs.filter((d) => d.status === 'pending').length
    : 0;
  const showDiffBar = isDiffMode && pendingDiffCount > 0;

  const pageHeightPx = pageHeightPxForMargin(marginMm);
  const marginPx = (marginMm * 96) / 25.4;
  const printableHeight = Math.max(
    0,
    (sheetHeight || pageHeightPx + marginPx * 2) - marginPx * 2
  );
  const pageCount = Math.max(
    1,
    Math.ceil(Math.max(1, printableHeight - 2) / pageHeightPx)
  );
  const gaps = useMemo(
    () => Array.from({ length: Math.max(0, pageCount - 1) }, (_, i) => i + 1),
    [pageCount]
  );

  const effectiveScale =
    previewZoom === 'fit' ? fitScale : clampZoom(previewZoom);
  const isTwoColActive = (() => {
    if (!selectedId || selectedId === 'header') return false;
    const sec = cv.sections.find((s) => s.id === selectedId);
    return sec ? sec.layout.columns >= 2 || sec.layout.display === 'two_column_list' : false;
  })();
  const selectedSection =
    selectedId && selectedId !== 'header'
      ? cv.sections.find((s) => s.id === selectedId) ?? null
      : null;

  // Fit-to-width measurement.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const update = () => {
      const available = el.clientWidth - 32;
      if (available <= 0) return;
      setFitScale(Math.min(1, Math.max(MIN_ZOOM, available / SHEET_WIDTH)));
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Ctrl/Cmd + wheel zoom on desktop.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const state = useCvStore.getState();
      const current =
        state.previewZoom === 'fit' ? fitScaleRef.current : state.previewZoom;
      state.setPreviewZoom(clampZoom(current - e.deltaY * 0.0015));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const zoomStep = (direction: 1 | -1) => {
    setPreviewZoom(clampZoom(effectiveScale + direction * 0.2));
  };

  // ---------------------------------------------------------------------
  // Horizontal Preview Sheet drag (right-edge flap open / header or left-edge close)
  // ---------------------------------------------------------------------
  const startDrag = (
    e: ReactPointerEvent<HTMLElement>,
    mode: 'open' | 'close'
  ) => {
    if (!isMobile) return;
    if (!e.isPrimary) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore unsupported capture
    }
    dragState.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastTime: performance.now(),
      velocity: 0,
      mode,
      axis: null,
      moved: false,
    };
  };

  const commitDrag = (
    mode: 'open' | 'close',
    pointerId: number,
    target: HTMLElement
  ) => {
    dragState.current = null;
    setDragMode(null);
    setDragOffset(0);
    setPreviewSheetOpen(mode === 'open');
    try {
      if (target.hasPointerCapture(pointerId)) {
        target.releasePointerCapture(pointerId);
      }
    } catch {
      // ignore unsupported capture
    }
  };

  const onDragMove = (e: ReactPointerEvent<HTMLElement>) => {
    const st = dragState.current;
    if (!st || st.pointerId !== e.pointerId) return;
    const dx = e.clientX - st.startX;
    const dy = e.clientY - st.startY;
    if (!st.axis) {
      if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
      st.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
      if (st.axis === 'x') {
        setDragMode(st.mode);
      }
    }
    if (st.axis !== 'x') return;
    st.moved = true;

    const now = performance.now();
    const dt = now - st.lastTime;
    if (dt > 0) {
      const instant = (e.clientX - st.lastX) / dt;
      st.velocity = st.velocity * 0.3 + instant * 0.7;
      st.lastX = e.clientX;
      st.lastTime = now;
    }

    if (st.mode === 'open') {
      if (dx <= -SWIPE_COMMIT_PX || st.velocity < -0.45) {
        commitDrag('open', st.pointerId, e.currentTarget);
        return;
      }
      // Gentle follow only until the commit threshold; rightward is rubber-banded.
      setDragOffset(dx > 0 ? dx * 0.28 : Math.max(dx, -SWIPE_COMMIT_PX));
    } else {
      if (dx >= SWIPE_COMMIT_PX || st.velocity > 0.45) {
        commitDrag('close', st.pointerId, e.currentTarget);
        return;
      }
      setDragOffset(dx < 0 ? dx * 0.28 : Math.min(dx, SWIPE_COMMIT_PX));
    }
  };

  const finishDrag = (e: ReactPointerEvent<HTMLElement>, cancelled = false) => {
    const st = dragState.current;
    if (!st || st.pointerId !== e.pointerId) return;
    dragState.current = null;
    const total = e.clientX - st.startX;
    const velocity = st.velocity;
    setDragMode(null);
    setDragOffset(0);
    if (cancelled) return;

    if (st.mode === 'open') {
      if (!st.moved) {
        setPreviewSheetOpen(true);
        return;
      }
      const shouldOpen = velocity < -0.11 || -total > SWIPE_COMMIT_PX;
      if (shouldOpen) setPreviewSheetOpen(true);
    } else {
      if (!st.moved) return;
      const shouldClose = velocity > 0.11 || total > SWIPE_COMMIT_PX;
      if (shouldClose) setPreviewSheetOpen(false);
    }
  };

  // ---------------------------------------------------------------------
  // Pinch zoom + double tap (1-finger pan stays native)
  // ---------------------------------------------------------------------
  const onScrollPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'touch') return;
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointersRef.current.size === 2) {
      const pts = Array.from(pointersRef.current.values());
      const distance = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      pinchRef.current = {
        distance: Math.max(1, distance),
        startScale: effectiveScale,
      };
    }
  };

  const onScrollPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'touch') return;
    if (!pointersRef.current.has(e.pointerId)) return;
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const pinch = pinchRef.current;
    if (pinch && pointersRef.current.size >= 2) {
      const pts = Array.from(pointersRef.current.values());
      const distance = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      setPreviewZoom(clampZoom(pinch.startScale * (distance / pinch.distance)));
    }
  };

  const onScrollPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'touch') return;
    const wasPinching = pointersRef.current.size >= 2 || pinchRef.current !== null;
    pointersRef.current.delete(e.pointerId);
    if (pointersRef.current.size < 2) pinchRef.current = null;
    if (wasPinching || e.type === 'pointercancel') return;
    const now = performance.now();
    const last = lastTapRef.current;
    if (
      now - last.time < 300 &&
      Math.hypot(e.clientX - last.x, e.clientY - last.y) < 24
    ) {
      setPreviewZoom(previewZoom === 'fit' ? 1.25 : 'fit');
      lastTapRef.current = { time: 0, x: 0, y: 0 };
    } else {
      lastTapRef.current = { time: now, x: e.clientX, y: e.clientY };
    }
  };

  const stageStyle =
    isMobile && dragMode
      ? {
          transform:
            dragMode === 'open'
              ? `translate3d(calc(100% + ${dragOffset}px), 0, 0)`
              : `translate3d(${dragOffset}px, 0, 0)`,
        }
      : undefined;

  const statusDanger = pageMode === 'single' && isOverflowing;
  const statusWarning =
    statusDanger ||
    atsReport.over_word_budget ||
    atsReport.bullet_length_warnings.length > 0;
  const pageLabel =
    pageCount === 1
      ? '1p'
      : pageMode === 'single'
        ? `1/${pageCount}p`
        : `${pageCount}p`;
  const statusText = `${pageLabel} · ${atsReport.word_count}w`;

  const statusButton = (
    <button
      type="button"
      className={`preview-status mono tabular ${
        statusDanger ? 'is-danger' : statusWarning ? 'is-warning' : ''
      }`}
      style={
        isMobile
          ? { height: '28px', padding: '0 8px', fontSize: '12px' }
          : undefined
      }
      onClick={() => setPageMode(pageMode === 'single' ? 'multi' : 'single')}
      title={
        pageMode === 'single'
          ? '1-page layout · tap for multi-page'
          : 'Multi-page layout · tap for 1-page'
      }
      aria-label={`Layout ${pageMode === 'single' ? '1 page' : 'multi-page'}, ${pageCount} pages, ${atsReport.word_count} words`}
    >
      {statusText}
    </button>
  );

  return (
    <>
      <section
        className={`preview-stage ${previewSheetOpen ? 'is-open' : ''} ${
          dragMode ? 'is-dragging' : ''
        }`}
        style={stageStyle}
        aria-hidden={isMobile && !previewSheetOpen ? true : undefined}
        onPointerDown={(e) => {
          if (!dragState.current && isMobile && previewSheetOpen && e.clientX <= 28) {
            startDrag(e, 'close');
          }
        }}
        onPointerMove={onDragMove}
        onPointerUp={(e) => finishDrag(e)}
        onPointerCancel={(e) => finishDrag(e, true)}
      >
        <header
          className="preview-sheet-head"
          style={
            isMobile
              ? {
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '8px',
                  padding: '8px 12px',
                  position: 'relative',
                  zIndex: 61,
                }
              : undefined
          }
          onPointerDown={(e) => {
            e.stopPropagation();
            startDrag(e, 'close');
          }}
          onPointerMove={onDragMove}
          onPointerUp={(e) => finishDrag(e)}
          onPointerCancel={(e) => finishDrag(e, true)}
        >
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
              minWidth: 0,
            }}
          >
            <span
              aria-hidden="true"
              style={{
                width: '3px',
                height: '18px',
                borderRadius: '999px',
                background: 'rgba(255, 255, 255, 0.24)',
                flexShrink: 0,
              }}
            />
            <span
              className="preview-sheet-title"
              style={{ textAlign: 'left' }}
            >
              Preview
            </span>
            {isMobile && statusButton}
          </div>
          <button
            type="button"
            className="icon-btn"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => setPreviewSheetOpen(false)}
            aria-label="Close preview"
            title="Close preview"
          >
            <X size={20} />
          </button>
        </header>

        <div
          className="preview-toolbar no-print"
          style={{
            position: 'relative',
            zIndex: 60,
            overflow: 'visible',
            flexWrap: 'nowrap',
          }}
        >
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              minWidth: 0,
            }}
          >
            {!isMobile && statusButton}

            {hasDiffProposal && (
              <div
                className="preview-mode-toggle"
                role="tablist"
                aria-label="Preview mode"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '2px',
                  padding: '2px',
                  borderRadius: '999px',
                  background: 'var(--ui-raised)',
                  flexShrink: 0,
                }}
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={previewViewMode === 'live'}
                  className={`preview-mode-btn ${previewViewMode === 'live' ? 'is-active' : ''}`}
                  style={{
                    height: '28px',
                    padding: '0 10px',
                    border: 'none',
                    borderRadius: '999px',
                    background:
                      previewViewMode === 'live' ? 'var(--ui-accent-soft)' : 'transparent',
                    color:
                      previewViewMode === 'live'
                        ? 'var(--ui-accent-pink)'
                        : 'var(--ui-text-secondary)',
                    fontSize: '12px',
                    fontWeight: 600,
                    lineHeight: 1,
                    cursor: 'pointer',
                    whiteSpace: 'nowrap',
                  }}
                  onClick={() => setPreviewViewMode('live')}
                >
                  Live
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={previewViewMode === 'diff'}
                  className={`preview-mode-btn ${previewViewMode === 'diff' ? 'is-active' : ''}`}
                  style={{
                    height: '28px',
                    padding: '0 10px',
                    border: 'none',
                    borderRadius: '999px',
                    background:
                      previewViewMode === 'diff' ? 'var(--ui-accent-soft)' : 'transparent',
                    color:
                      previewViewMode === 'diff'
                        ? 'var(--ui-accent-pink)'
                        : 'var(--ui-text-secondary)',
                    fontSize: '12px',
                    fontWeight: 600,
                    lineHeight: 1,
                    cursor: 'pointer',
                    whiteSpace: 'nowrap',
                  }}
                  onClick={() => setPreviewViewMode('diff')}
                >
                  Diff
                </button>
              </div>
            )}
          </div>

          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: isMobile ? '4px' : '6px',
              marginLeft: 'auto',
              flexShrink: 0,
            }}
          >
            <div className="zoom-cluster" role="group" aria-label="Zoom">
              {!isMobile && (
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => zoomStep(-1)}
                  aria-label="Zoom out"
                  title="Zoom out"
                >
                  <Minus size={20} />
                </button>
              )}
              <button
                type="button"
                className="zoom-pct mono tabular"
                style={
                  isMobile
                    ? {
                        minWidth: '42px',
                        padding: '0 6px',
                        background: 'var(--ui-raised)',
                        borderRadius: '999px',
                      }
                    : undefined
                }
                onClick={() => setPreviewZoom(previewZoom === 'fit' ? 1 : 'fit')}
                title={previewZoom === 'fit' ? 'Fit · tap for 100%' : 'Manual · tap for Fit'}
                aria-label={`Zoom ${Math.round(effectiveScale * 100)} percent`}
              >
                {Math.round(effectiveScale * 100)}%
              </button>
              {!isMobile && (
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => zoomStep(1)}
                  aria-label="Zoom in"
                  title="Zoom in"
                >
                  <Plus size={20} />
                </button>
              )}
            </div>

            <div className="preview-toolbar-actions">
              <button
                type="button"
                className="icon-btn"
                disabled={history.length === 0}
                onClick={undo}
                aria-label="Undo"
                title="Undo"
              >
                <Undo2 size={20} />
              </button>
              <button
                type="button"
                className="icon-btn"
                disabled={future.length === 0}
                onClick={redo}
                aria-label="Redo"
                title="Redo"
              >
                <Redo2 size={20} />
              </button>
              <button
                type="button"
                className="icon-btn"
                onClick={handleExportPdf}
                aria-label="Export PDF"
                title="Save PDF / Print"
              >
                <FileDown size={20} />
              </button>
              <div className="menu-wrap" ref={exportMenuRef}>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label="More export options"
                  aria-haspopup="menu"
                  aria-expanded={exportMenuOpen}
                  title="Export options"
                  onClick={() => setExportMenuOpen((v) => !v)}
                >
                  <MoreHorizontal size={20} />
                </button>
                {exportMenuOpen && (
                  <div
                    className="view-popover"
                    role="menu"
                    aria-label="Export options"
                    style={{ zIndex: 70 }}
                  >
                    {isMobile && (
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: '4px',
                          padding: '2px 4px 6px',
                          marginBottom: '2px',
                          borderBottom: '1px solid var(--ui-border)',
                        }}
                      >
                        <button
                          type="button"
                          className="icon-btn"
                          onClick={() => zoomStep(-1)}
                          aria-label="Zoom out"
                          title="Zoom out"
                        >
                          <Minus size={18} />
                        </button>
                        <button
                          type="button"
                          className="zoom-pct mono tabular"
                          onClick={() => setPreviewZoom(previewZoom === 'fit' ? 1 : 'fit')}
                          title={previewZoom === 'fit' ? 'Fit · tap for 100%' : 'Manual · tap for Fit'}
                          aria-label={`Zoom ${Math.round(effectiveScale * 100)} percent`}
                        >
                          {Math.round(effectiveScale * 100)}%
                        </button>
                        <button
                          type="button"
                          className="icon-btn"
                          onClick={() => zoomStep(1)}
                          aria-label="Zoom in"
                          title="Zoom in"
                        >
                          <Plus size={18} />
                        </button>
                      </div>
                    )}
                    <button
                      type="button"
                      role="menuitem"
                      className="menu-item"
                      onClick={() => {
                        setExportMenuOpen(false);
                        handleExportPdf();
                      }}
                    >
                      <FileDown size={17} />
                      Save PDF / Print
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      className="menu-item"
                      onClick={() => {
                        downloadPrintableHtml(sheetRef.current, docTitle);
                        setExportMenuOpen(false);
                      }}
                    >
                      <Code2 size={17} />
                      Download HTML
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      className="menu-item"
                      onClick={() => {
                        downloadCvJson(cv, docTitle);
                        setExportMenuOpen(false);
                      }}
                    >
                      <Download size={17} />
                      Export JSON
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        <div
          ref={scrollRef}
          className={`sheet-scroll ${previewZoom === 'fit' ? '' : 'is-manual'}`}
          style={{ position: 'relative', zIndex: 1 }}
          onPointerDown={onScrollPointerDown}
          onPointerMove={onScrollPointerMove}
          onPointerUp={onScrollPointerUp}
          onPointerCancel={onScrollPointerUp}
        >
          <div
            className="sheet-scale-box"
            style={{
              width: `${Math.round(SHEET_WIDTH * effectiveScale)}px`,
              height: sheetHeight ? `${Math.round(sheetHeight * effectiveScale)}px` : 'auto',
            }}
          >
            <div
              className="sheet-scale-inner"
              style={{ transform: `scale(${effectiveScale})` }}
            >
              <CvSheet
                ref={sheetRef}
                cv={cv}
                diffOverlay={
                  isDiffMode && activeDiffMessage?.diffs
                    ? { sectionDiffs: activeDiffMessage.diffs }
                    : undefined
                }
              />
              {gaps.map((pageNum) => (
                <div
                  key={pageNum}
                  className="page-gap-band no-print"
                  style={{ top: `${Math.round(marginPx + pageNum * pageHeightPx)}px` }}
                  aria-hidden="true"
                >
                  <span>Page {pageNum + 1}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {selectedId && (
          <div
            className="selection-dock no-print"
            style={showDiffBar ? { bottom: '76px' } : undefined}
            role="toolbar"
            aria-label="Selected item actions"
            onClick={(e) => e.stopPropagation()}
          >
            {selectedId === 'header' ? (
              <>
                <span
                  className="dock-indicator"
                  role="img"
                  aria-label="Header locked from AI"
                  title="Header locked from AI"
                >
                  <Lock size={22} />
                </span>
                <button
                  type="button"
                  className="dock-btn"
                  onClick={() => jumpToSection('header')}
                  aria-label="Edit contact"
                  title="Edit Contact"
                >
                  <Pencil size={24} />
                </button>
                <button
                  type="button"
                  className="dock-btn"
                  onClick={() => setSelectedId(null)}
                  aria-label="Deselect"
                  title="Deselect"
                >
                  <X size={24} />
                </button>
              </>
            ) : selectedSection ? (
              <>
                <button
                  type="button"
                  className="dock-btn is-ai"
                  onClick={() => appendAiMention(sectionMentionToken(selectedSection.heading))}
                  aria-label="Edit with AI"
                  title="Edit with AI"
                >
                  <Sparkles size={24} />
                </button>
                <button
                  type="button"
                  className="dock-btn"
                  onClick={() => jumpToSection(selectedSection.id)}
                  aria-label="Edit section"
                  title="Edit"
                >
                  <Pencil size={24} />
                </button>
                <button
                  type="button"
                  className={`dock-btn ${isTwoColActive ? 'is-active' : ''}`}
                  onClick={() =>
                    updateSectionLayout(selectedSection.id, {
                      columns: isTwoColActive ? 1 : 2,
                      display: isTwoColActive ? 'bullet_list' : 'two_column_list',
                    })
                  }
                  aria-label="Toggle two columns"
                  aria-pressed={isTwoColActive}
                  title="Toggle 1 / 2 columns"
                >
                  <Columns2 size={24} />
                </button>
                <button
                  type="button"
                  className={`dock-btn ${
                    selectedSection.layout.page_break_before ? 'is-active' : ''
                  }`}
                  onClick={() =>
                    updateSectionLayout(selectedSection.id, {
                      page_break_before: !selectedSection.layout.page_break_before,
                    })
                  }
                  aria-label="Toggle page break"
                  aria-pressed={selectedSection.layout.page_break_before}
                  title="Page break before section"
                >
                  <Scissors size={24} />
                </button>
                <button
                  type="button"
                  className="dock-btn"
                  onClick={() => setSelectedId(null)}
                  aria-label="Deselect"
                  title="Deselect"
                >
                  <X size={24} />
                </button>
              </>
            ) : null}
          </div>
        )}

        {showDiffBar && activeDiffMessage && (
          <div className="preview-diff-bar no-print" role="region" aria-label="AI diff actions">
            <span className="preview-diff-summary mono tabular">
              {pendingDiffCount} pending
            </span>
            <div className="preview-diff-actions">
              <button
                type="button"
                className="btn btn-primary btn-snug"
                onClick={() => {
                  acceptAllChat(activeDiffMessage.id);
                  setActiveDiffMessageId(null);
                  setPreviewViewMode('live');
                }}
              >
                <Check size={15} />
                Accept All
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-snug"
                onClick={() => {
                  rejectAllChat(activeDiffMessage.id);
                  setActiveDiffMessageId(null);
                  setPreviewViewMode('live');
                }}
              >
                <X size={15} />
                Reject All
              </button>
            </div>
          </div>
        )}
      </section>

      <button
        type="button"
        className={`preview-flap no-print ${previewSheetOpen ? 'is-hidden' : ''}`}
        onPointerDown={(e) => startDrag(e, 'open')}
        onPointerMove={onDragMove}
        onPointerUp={(e) => finishDrag(e)}
        onPointerCancel={(e) => finishDrag(e, true)}
        onClick={(e) => {
          if (e.detail === 0) setPreviewSheetOpen(true);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setPreviewSheetOpen(true);
          }
        }}
        aria-label={`Open preview (${pageCount} pages)`}
        title={`Open preview (${pageCount} pages)`}
      >
        <ChevronLeft size={18} aria-hidden="true" />
      </button>
    </>
  );
}
