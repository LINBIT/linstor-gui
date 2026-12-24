// SPDX-License-Identifier: GPL-3.0
//
// Copyright (c) 2024 LINBIT
//
// Author: Liang Li <liang.li@linbit.com>

import { describe, expect, it } from 'vitest';

import { isSvg, svgToDataUri } from '../isSvg';

describe('isSvg', () => {
  it('accepts SVG documents, with or without a prolog', () => {
    expect(isSvg('<svg xmlns="http://www.w3.org/2000/svg"><rect width="1" height="1"/></svg>')).toBe(true);
    expect(isSvg('  <svg></svg>\n')).toBe(true);
    expect(
      isSvg(
        '<?xml version="1.0"?>\n<!-- logo -->\n<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd"><svg/>',
      ),
    ).toBe(true);
  });

  it('rejects URLs, plain text and other markup', () => {
    expect(isSvg('https://cdn.example.com/logo.svg')).toBe(false);
    expect(isSvg('not svg')).toBe(false);
    expect(isSvg('')).toBe(false);
    expect(isSvg('<html><body><svg></svg></body></html>')).toBe(false);
  });

  it('rejects malformed SVG', () => {
    expect(isSvg('<svg><rect></svg>')).toBe(false);
    expect(isSvg('<svg>')).toBe(false);
  });
});

describe('svgToDataUri', () => {
  it('encodes raw SVG markup into a utf-8 data URI', () => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle r="4"/></svg>';
    expect(svgToDataUri(svg)).toBe(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`);
  });
});

describe('svgToDataUri namespace', () => {
  const NS = 'xmlns="http://www.w3.org/2000/svg"';
  const decode = (svg: string) => decodeURIComponent(svgToDataUri(svg).split(',')[1]);

  it.each([
    ['a bare root', '<svg viewBox="0 0 1 1"><g/></svg>', `<svg ${NS} viewBox="0 0 1 1"><g/></svg>`],
    ['only a prefixed namespace', '<svg xmlns:xlink="x"></svg>', `<svg ${NS} xmlns:xlink="x"></svg>`],
    ['a comment naming the tag', '<!-- <svg> --><svg></svg>', `<!-- <svg> --><svg ${NS}></svg>`],
    ['a ">" in an attribute', '<svg data-a="a>b"></svg>', `<svg ${NS} data-a="a>b"></svg>`],
  ])('adds the namespace to %s', (_, svg, expected) => {
    expect(decode(svg)).toBe(expected);
  });

  it('leaves a declared namespace and nested svg elements alone', () => {
    const svg = `<svg ${NS}><svg x="1"></svg></svg>`;
    expect(decode(svg)).toBe(svg);
  });
});
