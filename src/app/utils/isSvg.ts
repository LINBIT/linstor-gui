// SPDX-License-Identifier: GPL-3.0
//
// Copyright (c) 2024 LINBIT
//
// Author: Liang Li <liang.li@linbit.com>

// True when the string is an SVG document: well-formed XML whose root element
// is <svg>. The browser's own XML parser does the work, which is why this
// replaced is-svg (it bundled a SAX parser that pulls in Node's `stream`).
export const isSvg = (input: string): boolean => {
  const text = input.trim();
  // Cheap reject for URLs and other plain strings before parsing.
  if (!text.includes('<svg')) return false;

  const doc = new DOMParser().parseFromString(text, 'image/svg+xml');
  return doc.getElementsByTagName('parsererror').length === 0 && doc.documentElement.localName === 'svg';
};

// Comments are matched too, so that a "<svg" written inside one is skipped.
const COMMENT_OR_ROOT_TAG = /<!--[\s\S]*?-->|<svg(?=[\s/>])(?:"[^"]*"|'[^']*'|[^>"'])*>/g;

// Inline SVG gets its namespace from the HTML parser, but an <img> shows
// nothing unless the document declares it.
const withNamespace = (svg: string): string =>
  svg.replace(COMMENT_OR_ROOT_TAG, (match, offset: number) => {
    const isRoot =
      !match.startsWith('<!--') &&
      !svg
        .slice(0, offset)
        .replace(/<!--[\s\S]*?-->/g, '')
        .includes('<svg');
    return isRoot && !/\sxmlns\s*=/.test(match)
      ? match.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"')
      : match;
  });

/** Encodes SVG markup as a data URI so custom logos render safely inside an <img> element. */
export const svgToDataUri = (svg: string): string =>
  `data:image/svg+xml;charset=utf-8,${encodeURIComponent(withNamespace(svg))}`;
