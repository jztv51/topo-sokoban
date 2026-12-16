import { useEffect, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

interface ModalProps {
  title?: string;
  children: ReactNode;
  onClose?: () => void;
  className?: string;
  /** 点击遮罩是否关闭，默认与 onClose 一致。 */
  closeOnBackdrop?: boolean;
}

export function Modal({ title, children, onClose, className = '', closeOnBackdrop = true }: ModalProps) {
  useEffect(() => {
    if (!onClose) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  return createPortal(
    <div
      className="modal-backdrop"
      onPointerDown={(e) => {
        if (closeOnBackdrop && onClose && e.target === e.currentTarget) onClose();
      }}
    >
      <div className={`modal-panel ${className}`} role="dialog" aria-modal="true" aria-label={title ?? '对话框'}>
        {title !== undefined && (
          <div className="modal-head">
            <h2>{title}</h2>
            {onClose && (
              <button type="button" className="icon-button" onClick={onClose} aria-label="关闭">
                ×
              </button>
            )}
          </div>
        )}
        <div className="modal-body">{children}</div>
      </div>
    </div>,
    document.body,
  );
}
