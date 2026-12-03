import * as React from "react";
import { cn } from "@/lib/utils";
import { X } from "lucide-react";

interface SheetProps {
  open: boolean;
  onClose: () => void;
  children: React.ReactNode;
  title?: React.ReactNode;
  /** mobile = bottom sheet with grabber; full = full-screen on mobile */
  size?: "mobile" | "full";
  /** Optional sticky footer node (e.g. action buttons). */
  footer?: React.ReactNode;
  /** Desktop only: let the user drag the modal around by its header. */
  draggable?: boolean;
}

/**
 * Bottom-sheet that turns into a centered modal on desktop.
 * Layout is a strict flex column so the body scrolls but the
 * header & footer stay fixed within the sheet bounds.
 */
export function Sheet({
  open,
  onClose,
  children,
  title,
  size = "mobile",
  footer,
  draggable = false,
}: SheetProps) {
  const panelRef = React.useRef<HTMLDivElement>(null);
  const [offset, setOffset] = React.useState({ x: 0, y: 0 });
  const dragRef = React.useRef<{ startX: number; startY: number; baseX: number; baseY: number; rect: DOMRect } | null>(null);

  // Each time the sheet opens it starts back in its default position.
  React.useEffect(() => {
    if (open) setOffset({ x: 0, y: 0 });
  }, [open]);

  const canDrag = () =>
    draggable && typeof window !== "undefined" && window.matchMedia("(min-width: 768px)").matches;

  function onHeaderPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (!canDrag() || e.button !== 0 || !panelRef.current) return;
    // Don't hijack clicks on buttons/inputs inside the header (e.g. close).
    if ((e.target as HTMLElement).closest("button, a, input, textarea, select")) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      baseX: offset.x,
      baseY: offset.y,
      rect: panelRef.current.getBoundingClientRect(),
    };
  }

  function onHeaderPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const d = dragRef.current;
    if (!d) return;
    let dx = e.clientX - d.startX;
    let dy = e.clientY - d.startY;
    // Keep at least part of the header reachable so the modal can't be lost off-screen.
    const keep = 80;
    dx = Math.min(Math.max(dx, keep - d.rect.right), window.innerWidth - keep - d.rect.left);
    dy = Math.min(Math.max(dy, -d.rect.top), window.innerHeight - 56 - d.rect.top);
    setOffset({ x: d.baseX + dx, y: d.baseY + dy });
  }

  function onHeaderPointerUp(e: React.PointerEvent<HTMLDivElement>) {
    if (!dragRef.current) return;
    dragRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
  }

  React.useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", handler);
    return () => {
      document.body.style.overflow = "";
      document.removeEventListener("keydown", handler);
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex flex-col">
      <div
        className="absolute inset-0 bg-black/50 animate-fade-in"
        onClick={onClose}
        aria-hidden
      />
      <div
        ref={panelRef}
        style={offset.x || offset.y ? { translate: `${offset.x}px ${offset.y}px` } : undefined}
        className={cn(
          "relative mt-auto w-full bg-background animate-slide-up flex flex-col",
          "border-t border-border shadow-2xl rounded-t-3xl",
          size === "mobile" && "max-h-[92dvh]",
          size === "full" && "h-[100dvh] rounded-none",
          "md:max-w-xl md:mx-auto md:mb-6 md:rounded-3xl md:border md:max-h-[88dvh]"
        )}
        role="dialog"
        aria-modal="true"
      >
        <div className="flex justify-center pt-2 pb-1 md:hidden shrink-0">
          <div className="h-1.5 w-12 rounded-full bg-muted-foreground/30" />
        </div>

        <div
          className={cn(
            "flex items-center justify-between px-5 pt-1 pb-3 shrink-0 border-b border-border/60",
            draggable && "md:cursor-move md:select-none md:touch-none"
          )}
          onPointerDown={onHeaderPointerDown}
          onPointerMove={onHeaderPointerMove}
          onPointerUp={onHeaderPointerUp}
          onPointerCancel={onHeaderPointerUp}
          onDoubleClick={() => canDrag() && setOffset({ x: 0, y: 0 })}
        >
          <h2 className="text-base font-semibold text-balance min-w-0 truncate pr-2">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-2 hover:bg-muted no-tap-highlight shrink-0"
            aria-label="סגירה"
          >
            <X size={20} />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto scrollbar-thin px-5 py-4">
          {children}
        </div>

        {footer && (
          <div className="shrink-0 border-t border-border bg-background px-5 py-3 safe-bottom">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
