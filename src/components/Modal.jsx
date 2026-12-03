// src/components/Modal.jsx
import React from 'react';

export function Modal({ aberto, titulo, onClose, children, footer }) {
  if (!aberto) return null;
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-dialog" onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <h3>{titulo}</h3>
          {onClose && (
            <button className="mini-btn" onClick={onClose} title="Fechar">✕</button>
          )}
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-footer">{footer}</div>}
      </div>
    </div>
  );
}
