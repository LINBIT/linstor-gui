// SPDX-License-Identifier: GPL-3.0
//
// Copyright (c) 2026 LINBIT
//
// Author: Liang Li <liang.li@linbit.com>

import React from 'react';

import { parseRawSvg } from './parseSvg';

export interface InlineSvgProps {
  /** Trusted build-time SVG markup imported with `?raw`. */
  svg: string;
  width?: number | string;
  height?: number | string;
  className?: string;
  style?: React.CSSProperties;
  onClick?: () => void;
  title?: string;
}

const escapeXml = (text: string): string => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Renders a build-time `?raw` SVG inline without runtime fetches or `react-inlinesvg`. */
export const InlineSvg = React.forwardRef<SVGSVGElement, InlineSvgProps>(
  ({ svg, width, height, className, style, onClick, title }, ref) => {
    const parsed = parseRawSvg(svg);
    const html = title ? `<title>${escapeXml(title)}</title>${parsed.innerHtml}` : parsed.innerHtml;

    return (
      <svg
        ref={ref}
        xmlns="http://www.w3.org/2000/svg"
        viewBox={parsed.viewBox}
        fill={parsed.fill}
        width={width ?? parsed.width}
        height={height ?? parsed.height}
        className={className}
        style={style}
        onClick={onClick}
        dangerouslySetInnerHTML={{ __html: html }}
      />
    );
  },
);
InlineSvg.displayName = 'InlineSvg';

export default InlineSvg;
