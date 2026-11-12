/** In-page toast stack. Each product panel owns one provider. */
import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';
import { AlertIcon, CheckIcon, DotIcon, XIcon } from './icons.ts';

export type ToastKind = 'ok' | 'err' | 'info';

export interface ToastItem {
  id: number;
  kind: ToastKind;
  text: string;
}

export interface ToastApi {
  push: (kind: ToastKind, text: string) => void;
}

const ToastContext = createContext<ToastApi>({ push: () => {} });

export function useToast(): ToastApi {
  return useContext(ToastContext);
}

export function ToastProvider({ children }: { children: ReactNode }): ReactNode {
  const [items, setItems] = useState<ToastItem[]>([]);
  const nextId = useRef(1);

  const remove = useCallback((id: number) => {
    setItems((current) => current.filter((item) => item.id !== id));
  }, []);

  const push = useCallback(
    (kind: ToastKind, text: string) => {
      const id = nextId.current++;
      setItems((current) => [...current.slice(-3), { id, kind, text }]);
      window.setTimeout(() => remove(id), kind === 'err' ? 7000 : 4000);
    },
    [remove],
  );

  return (
    <ToastContext.Provider value={{ push }}>
      {children}
      <div className="ea-toasts" role="status" aria-live="polite">
        {items.map((item) => (
          <div className={`ea-toast ea-toast-${item.kind}`} key={item.id}>
            <span className="ea-toast-icon">
              {item.kind === 'ok' ? <CheckIcon size={15} /> : item.kind === 'err' ? <AlertIcon size={15} /> : <DotIcon size={14} />}
            </span>
            <span className="ea-toast-text">{item.text}</span>
            <button className="ea-toast-close" onClick={() => remove(item.id)} aria-label="关闭提示">
              <XIcon size={13} />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
