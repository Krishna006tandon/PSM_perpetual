import React, { useRef, useLayoutEffect, useEffect, useCallback } from 'react';

const AutoResizeTextarea = ({
  value,
  onChange,
  onInput,
  onBlur,
  onKeyDown,
  onFocus,
  disabled,
  style,
  className,
  placeholder,
  minHeight = 36,
  spellCheck = true,
  dataGramm = 'false',
  ...rest
}) => {
  const textareaRef = useRef(null);
  const lastWidthRef = useRef(0);
  const borderVerticalRef = useRef(null);
  const lastMeasuredRef = useRef({ value: undefined, width: 0, minHeight: undefined });

  const adjustHeight = useCallback((force = false) => {
    const el = textareaRef.current;
    if (!el) return;

    const currentValue = el.value || '';
    const currentWidth = el.clientWidth;
    if (
      !force &&
      lastMeasuredRef.current.value === currentValue &&
      lastMeasuredRef.current.minHeight === minHeight &&
      (currentWidth === 0 || Math.abs(currentWidth - lastMeasuredRef.current.width) <= 1)
    ) {
      return;
    }

    if (borderVerticalRef.current === null) {
      const computed = window.getComputedStyle(el);
      borderVerticalRef.current =
        (parseFloat(computed.borderTopWidth) || 0) +
        (parseFloat(computed.borderBottomWidth) || 0);
    }

    // Reset height temporarily so scrollHeight can shrink if content was deleted
    el.style.height = 'auto';

    const targetHeight = Math.ceil(el.scrollHeight + borderVerticalRef.current);
    el.style.height = `${Math.max(targetHeight, minHeight)}px`;

    lastMeasuredRef.current = {
      value: currentValue,
      width: currentWidth || lastMeasuredRef.current.width,
      minHeight
    };
  }, [minHeight]);

  useLayoutEffect(() => {
    adjustHeight();
  }, [value, adjustHeight]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;

    lastWidthRef.current = el.clientWidth;
    adjustHeight();

    if (window.ResizeObserver) {
      const ro = new ResizeObserver((entries) => {
        for (const entry of entries) {
          const width = entry.contentRect.width;
          if (width > 0 && Math.abs(width - lastWidthRef.current) > 1) {
            lastWidthRef.current = width;
            adjustHeight(true);
          }
        }
      });
      ro.observe(el);
      return () => ro.disconnect();
    }

    const handleResize = () => adjustHeight(true);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [adjustHeight]);

  const handleChange = (e) => {
    if (onChange) onChange(e);
    adjustHeight();
  };

  const handleInputInternal = (e) => {
    if (onInput) onInput(e);
    adjustHeight();
  };

  return (
    <textarea
      ref={textareaRef}
      value={value || ''}
      onChange={handleChange}
      onInput={handleInputInternal}
      onBlur={onBlur}
      onKeyDown={onKeyDown}
      onFocus={onFocus}
      disabled={disabled}
      placeholder={placeholder}
      spellCheck={spellCheck}
      data-spellcheck={spellCheck === false ? 'false' : 'true'}
      data-gramm={dataGramm}
      className={className}
      style={{
        width: '100%',
        overflowY: 'hidden',
        overflowX: 'hidden',
        resize: 'none',
        ...style
      }}
      {...rest}
    />
  );
};

export default React.memo(AutoResizeTextarea);
