import React, { useEffect, useRef, useState } from 'react';

export interface NumericInputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type' | 'value' | 'onChange'> {
  value: number | '' | undefined | null;
  onValueChange: (value: number | '') => void;
  darkScheme?: boolean;
}

export const NumericInput: React.FC<NumericInputProps> = ({
  value,
  onValueChange,
  onFocus,
  onBlur,
  onMouseDown,
  onMouseUp,
  onWheel,
  step = 'any',
  className = '',
  darkScheme = true,
  ...rest
}) => {
  const formatProp = (v: number | '' | undefined | null): string =>
    v === '' || v === undefined || v === null || Number.isNaN(v) ? '' : String(v);

  const [draft, setDraft] = useState<string>(() => formatProp(value));
  const isFocusedRef = useRef(false);
  const justFocusedRef = useRef(false);
  const mouseDownPosRef = useRef<{ x: number; y: number } | null>(null);
  const valueAtMouseDownRef = useRef<string>(draft);

  useEffect(() => {
    const incoming = formatProp(value);
    if (!isFocusedRef.current) {
      setDraft(incoming);
      return;
    }

    if (draft === '' && incoming === '') return;
    if (draft !== '' && Number(draft) === value) return;
    setDraft(incoming);
  }, [value, draft]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.validity?.badInput) {
      return;
    }

    const raw = e.target.value;
    setDraft(raw);

    if (raw === '') {
      onValueChange('');
      return;
    }

    const parsed = Number(raw);
    if (!Number.isNaN(parsed)) {
      onValueChange(parsed);
    }
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLInputElement>) => {
    mouseDownPosRef.current = { x: e.clientX, y: e.clientY };
    valueAtMouseDownRef.current = e.currentTarget.value;
    onMouseDown?.(e);
  };

  const handleFocus = (e: React.FocusEvent<HTMLInputElement>) => {
    isFocusedRef.current = true;
    justFocusedRef.current = true;
    e.currentTarget.select();
    onFocus?.(e);
  };

  const handleMouseUp = (e: React.MouseEvent<HTMLInputElement>) => {
    if (justFocusedRef.current) {
      justFocusedRef.current = false;
      const down = mouseDownPosRef.current;
      const moved = down ? Math.hypot(e.clientX - down.x, e.clientY - down.y) : 999;
      if (moved < 4 && e.currentTarget.value === valueAtMouseDownRef.current) {
        e.currentTarget.select();
      }
    }
    onMouseUp?.(e);
  };

  const handleBlur = (e: React.FocusEvent<HTMLInputElement>) => {
    isFocusedRef.current = false;
    justFocusedRef.current = false;
    if (draft !== '') {
      const parsed = Number(draft);
      if (!Number.isNaN(parsed)) {
        setDraft(String(parsed));
      } else {
        setDraft('');
      }
    }
    onBlur?.(e);
  };

  const handleWheel = (e: React.WheelEvent<HTMLInputElement>) => {
    if (document.activeElement === e.currentTarget) {
      e.currentTarget.blur();
    }
    onWheel?.(e);
  };

  return (
    <input
      {...rest}
      type="number"
      step={step}
      value={draft}
      onChange={handleChange}
      onMouseDown={handleMouseDown}
      onFocus={handleFocus}
      onMouseUp={handleMouseUp}
      onBlur={handleBlur}
      onWheel={handleWheel}
      className={`${darkScheme ? 'numeric-dark' : ''} ${className}`.trim()}
    />
  );
};
