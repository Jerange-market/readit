"use client";

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { createPortal } from "react-dom";

export type BookMenuIconName =
  | "pin"
  | "unpin"
  | "read"
  | "book"
  | "link"
  | "edit"
  | "trash";

export type BookMenuItem = {
  id: string;
  label: string;
  icon: BookMenuIconName;
  tone?: "default" | "danger";
  disabled?: boolean;
  dividerBefore?: boolean;
  onSelect: () => void | Promise<void>;
};

type BookContextMenuProps = {
  open: boolean;
  x: number;
  y: number;
  title: string;
  subtitle?: string;
  items: BookMenuItem[];
  onClose: () => void;
};

function MenuActionIcon({ name }: { name: BookMenuIconName }) {
  const common = {
    "aria-hidden": true,
    viewBox: "0 0 24 24",
    className: "h-4 w-4",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
  };

  if (name === "pin") {
    return (
      <svg {...common}>
        <path d="M9 4h6l-1 5 3 3H7l3-3-1-5Z" />
        <path d="M12 12v8" />
      </svg>
    );
  }
  if (name === "unpin") {
    return (
      <svg {...common}>
        <path d="M9 4h6l-1 5 3 3H7l3-3-1-5Z" />
        <path d="M12 12v8M4 4l16 16" />
      </svg>
    );
  }
  if (name === "read") {
    return (
      <svg {...common}>
        <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v17H6.5A2.5 2.5 0 0 0 4 22V5.5Z" />
        <path d="M4 18.5A2.5 2.5 0 0 0 6.5 21H20" />
        <path d="M8 8h7M8 12h5" />
      </svg>
    );
  }
  if (name === "book") {
    return (
      <svg {...common}>
        <path d="M5 4h14v16H5z" />
        <path d="M9 8h6M9 12h6" />
      </svg>
    );
  }
  if (name === "link") {
    return (
      <svg {...common}>
        <path d="M10 13a5 5 0 0 0 7.1.1l2-2A5 5 0 0 0 12 4.1l-1.1 1.1" />
        <path d="M14 11a5 5 0 0 0-7.1-.1l-2 2A5 5 0 0 0 12 19.9l1.1-1.1" />
      </svg>
    );
  }
  if (name === "edit") {
    return (
      <svg {...common}>
        <path d="M12 20h9" />
        <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z" />
      </svg>
    );
  }
  return (
    <svg {...common}>
      <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" />
      <path d="M10 11v5M14 11v5" />
    </svg>
  );
}

export default function BookContextMenu({
  open,
  x,
  y,
  title,
  subtitle,
  items,
  onClose,
}: BookContextMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState({ left: x, top: y });

  useLayoutEffect(() => {
    if (!open) return;
    const menu = menuRef.current;
    if (!menu) return;
    const margin = 8;
    const rect = menu.getBoundingClientRect();
    const left = Math.max(margin, Math.min(x, window.innerWidth - rect.width - margin));
    const top = Math.max(margin, Math.min(y, window.innerHeight - rect.height - margin));
    setPosition({ left, top });
  }, [items.length, open, x, y]);

  useEffect(() => {
    if (!open) return;

    const focusTimer = window.setTimeout(() => {
      const firstItem = menuRef.current?.querySelector<HTMLButtonElement>(
        '[role="menuitem"]:not(:disabled)',
      );
      firstItem?.focus();
    }, 0);

    const handlePointerDown = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) {
        onClose();
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    };
    const handleClose = () => onClose();

    document.addEventListener("pointerdown", handlePointerDown, true);
    document.addEventListener("keydown", handleKeyDown);
    window.addEventListener("resize", handleClose);
    window.addEventListener("blur", handleClose);
    window.addEventListener("scroll", handleClose, true);
    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener("pointerdown", handlePointerDown, true);
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("resize", handleClose);
      window.removeEventListener("blur", handleClose);
      window.removeEventListener("scroll", handleClose, true);
    };
  }, [onClose, open]);

  if (!open || typeof document === "undefined") return null;

  const handleMenuKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const menuItems = Array.from(
      menuRef.current?.querySelectorAll<HTMLButtonElement>(
        '[role="menuitem"]:not(:disabled)',
      ) ?? [],
    );
    if (menuItems.length === 0) return;

    const currentIndex = menuItems.findIndex((item) => item === document.activeElement);
    if (event.key === "ArrowDown") {
      event.preventDefault();
      menuItems[(currentIndex + 1 + menuItems.length) % menuItems.length]?.focus();
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      const nextIndex = currentIndex <= 0 ? menuItems.length - 1 : currentIndex - 1;
      menuItems[nextIndex]?.focus();
    } else if (event.key === "Home") {
      event.preventDefault();
      menuItems[0]?.focus();
    } else if (event.key === "End") {
      event.preventDefault();
      menuItems[menuItems.length - 1]?.focus();
    } else if (event.key === "Tab") {
      event.preventDefault();
      onClose();
    }
  };

  return createPortal(
    <div
      ref={menuRef}
      role="menu"
      aria-label={`Actions for ${title}`}
      onKeyDown={handleMenuKeyDown}
      onContextMenu={(event) => event.preventDefault()}
      style={{ left: position.left, top: position.top }}
      className="readit-context-menu fixed z-[120] w-64 max-w-[calc(100vw-1rem)] overflow-hidden rounded-2xl border border-white/10 bg-[#161d29]/95 p-1.5 text-slate-100 shadow-[0_28px_70px_-18px_rgba(0,0,0,0.95)] backdrop-blur-xl"
    >
      <div className="border-b border-white/[0.08] px-2.5 pb-2 pt-1.5">
        <p className="truncate text-sm font-bold text-white">{title}</p>
        <p className="mt-0.5 truncate text-[11px] font-medium text-slate-400">
          {subtitle ?? "Uploaded by you"}
        </p>
      </div>
      <div className="pt-1">
        {items.map((item) => (
          <div key={item.id}>
            {item.dividerBefore && (
              <div role="separator" className="my-1 h-px bg-white/[0.08]" />
            )}
            <button
              type="button"
              role="menuitem"
              disabled={item.disabled}
              onClick={() => {
                if (item.disabled) return;
                onClose();
                void item.onSelect();
              }}
              className={`readit-context-item flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-sm font-semibold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400/70 disabled:cursor-not-allowed disabled:opacity-45 ${
                item.tone === "danger"
                  ? "text-rose-200 hover:bg-rose-500/15 hover:text-rose-100 focus:bg-rose-500/15"
                  : "text-slate-200 hover:bg-white/[0.08] hover:text-white focus:bg-white/[0.08] focus:text-white"
              }`}
            >
              <span
                aria-hidden="true"
                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border ${
                  item.tone === "danger"
                    ? "border-rose-400/20 bg-rose-500/10 text-rose-300"
                    : "border-white/10 bg-white/[0.04] text-slate-300"
                }`}
              >
                <MenuActionIcon name={item.icon} />
              </span>
              <span className="min-w-0 flex-1 truncate">{item.label}</span>
            </button>
          </div>
        ))}
      </div>
    </div>,
    document.body,
  );
}
