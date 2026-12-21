// SPDX-License-Identifier: GPL-3.0
//
// Copyright (c) 2026 LINBIT
//
// Author: Liang Li <liang.li@linbit.com>

export interface ParsedSvg {
  viewBox?: string;
  fill?: string;
  width?: string;
  height?: string;
  innerHtml: string;
}

const SVG_OPEN_RE = /<svg\b([^>]*)>([\s\S]*?)<\/svg>/i;
const ATTR_RE = /\b(viewBox|fill|width|height)\s*=\s*["']([^"']*)["']/gi;

const cache = new Map<string, ParsedSvg>();

/** Extracts root attributes and inner markup from a build-time `?raw` SVG string. */
export const parseRawSvg = (raw: string): ParsedSvg => {
  const cached = cache.get(raw);
  if (cached) return cached;

  const match = SVG_OPEN_RE.exec(raw);
  if (!match) {
    const empty: ParsedSvg = { innerHtml: '' };
    cache.set(raw, empty);
    return empty;
  }

  const [, rawAttrs, innerHtml] = match;
  const parsed: ParsedSvg = { innerHtml };

  for (const attrMatch of rawAttrs.matchAll(ATTR_RE)) {
    const key = attrMatch[1].toLowerCase();
    const val = attrMatch[2];
    if (key === 'viewbox') parsed.viewBox = val;
    else if (key === 'fill') parsed.fill = val;
    else if (key === 'width') parsed.width = val;
    else if (key === 'height') parsed.height = val;
  }

  cache.set(raw, parsed);
  return parsed;
};
