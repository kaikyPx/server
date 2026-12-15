import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown } from 'lucide-react';

export interface ShopFilterOption {
  value: string;
  label: string;
  renderContent?: () => ReactNode;
  renderTrigger?: () => ReactNode;
}

export function ShopFilterSelect({
  id,
  ariaLabel,
  value,
  options,
  onChange,
}: {
  id: string;
  ariaLabel: string;
  value: string;
  options: ShopFilterOption[];
  onChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [menuStyle, setMenuStyle] = useState<{
    top: number;
    left: number;
    minWidth: number;
    maxHeight: number;
  } | null>(null);

  const selected = options.find((o) => o.value === value) ?? options[0];

  useEffect(() => {
    if (!open) return;

    const updatePosition = () => {
      const btn = triggerRef.current;
      if (!btn) return;
      const rect = btn.getBoundingClientRect();
      const viewportH = window.innerHeight;
      const viewportW = window.innerWidth;
      const spaceBelow = viewportH - rect.bottom - 10;
      const spaceAbove = rect.top - 10;
      const openUp = spaceBelow < 180 && spaceAbove > spaceBelow;
      const maxHeight = Math.max(140, Math.min(300, openUp ? spaceAbove : spaceBelow));
      const minWidth = Math.max(rect.width, 148);
      const left = Math.max(8, Math.min(rect.left, viewportW - minWidth - 8));
      const top = openUp ? Math.max(8, rect.top - maxHeight - 4) : rect.bottom + 4;
      setMenuStyle({ top, left, minWidth, maxHeight });
    };

    updatePosition();

    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      setOpen(false);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown, { passive: true });
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const menuNode =
    open && menuStyle ? (
      <div
        ref={menuRef}
        className="md-shop-filter-menu"
        role="listbox"
        aria-label={ariaLabel}
        style={{
          top: `${menuStyle.top}px`,
          left: `${menuStyle.left}px`,
          minWidth: `${menuStyle.minWidth}px`,
          maxHeight: `${menuStyle.maxHeight}px`,
        }}
      >
        {options.map((opt) => {
          const isSelected = opt.value === value;
          return (
            <button
              key={opt.value}
              type="button"
              role="option"
              aria-selected={isSelected}
              className={`md-shop-filter-option${isSelected ? ' is-selected' : ''}`}
              onClick={() => {
                onChange(opt.value);
                setOpen(false);
              }}
            >
              {opt.renderContent ? opt.renderContent() : <span>{opt.label}</span>}
            </button>
          );
        })}
      </div>
    ) : null;

  return (
    <>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        className={`md-singles-select md-shop-filter-trigger${open ? ' is-open' : ''}`}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
      >
        <span className="md-shop-filter-trigger-content">
          {selected?.renderTrigger
            ? selected.renderTrigger()
            : selected?.renderContent
              ? selected.renderContent()
              : selected?.label}
        </span>
        <ChevronDown className="md-shop-filter-chevron" size={13} aria-hidden="true" />
      </button>
      {menuNode && typeof document !== 'undefined' ? createPortal(menuNode, document.body) : null}
    </>
  );
}
