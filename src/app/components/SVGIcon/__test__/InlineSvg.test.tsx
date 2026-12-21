// SPDX-License-Identifier: GPL-3.0
//
// Copyright (c) 2026 LINBIT
//
// Author: Liang Li <liang.li@linbit.com>

import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render } from '@testing-library/react';

import InlineSvg from '../InlineSvg';
import { parseRawSvg } from '../parseSvg';

describe('parseRawSvg', () => {
  it('extracts attributes and inner markup, stripping xml prolog and comments', () => {
    const raw =
      '<?xml version="1.0"?>\n<!-- comment -->\n<svg width="24" height="24" viewBox="0 0 24 24" fill="none"><path d="M0 0"/></svg>';
    expect(parseRawSvg(raw)).toEqual({
      width: '24',
      height: '24',
      viewBox: '0 0 24 24',
      fill: 'none',
      innerHtml: '<path d="M0 0"/>',
    });
  });

  it('returns empty innerHtml when input is not an svg', () => {
    expect(parseRawSvg('plain text')).toEqual({ innerHtml: '' });
  });
});

describe('InlineSvg', () => {
  it('renders inline svg with overridden dimensions, title, and click handler', () => {
    const onClick = vi.fn();
    const raw = '<svg width="30" height="30" viewBox="0 0 30 30" fill="none"><circle r="5"/></svg>';
    const { container } = render(
      <InlineSvg svg={raw} width={16} height={16} className="test-icon" title="Status <ok>" onClick={onClick} />,
    );

    const svg = container.querySelector('svg');
    expect(svg).not.toBeNull();
    expect(svg).toHaveAttribute('width', '16');
    expect(svg).toHaveAttribute('height', '16');
    expect(svg).toHaveAttribute('viewBox', '0 0 30 30');
    expect(svg).toHaveClass('test-icon');
    expect(svg?.querySelector('title')?.textContent).toBe('Status <ok>');
    expect(svg?.querySelector('circle')).not.toBeNull();

    fireEvent.click(svg as SVGSVGElement);
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});
