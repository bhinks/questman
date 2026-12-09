import { describe, expect, it } from 'vitest';
import { libraryKey, parseImportList, planImport, splitCsvLine } from './mediaImport';

describe('parseImportList', () => {
  it('reads title,platform lines with the platform optional', () => {
    expect(parseImportList('Chrono Trigger,SNES\nHades\n  Celeste , Switch  ')).toEqual([
      { title: 'Chrono Trigger', platform: 'SNES' },
      { title: 'Hades' },
      { title: 'Celeste', platform: 'Switch' },
    ]);
  });

  it('skips a header, blank lines and comments, and handles CRLF and a BOM', () => {
    expect(parseImportList('﻿title,platform\r\n\r\n# owned\r\nEarthBound,SNES\r\n')).toEqual([
      { title: 'EarthBound', platform: 'SNES' },
    ]);
  });

  it('keeps commas inside quotes and in long unquoted titles', () => {
    expect(parseImportList('"Warhammer 40,000: Boltgun",PC\nHello, Neighbor, Xbox')).toEqual([
      { title: 'Warhammer 40,000: Boltgun', platform: 'PC' },
      { title: 'Hello, Neighbor', platform: 'Xbox' },
    ]);
    expect(splitCsvLine('"say ""hi""",PS2')).toEqual(['say "hi"', 'PS2']);
  });

  it('reads tab-separated lines too', () => {
    expect(parseImportList('Okami\tPS2')).toEqual([{ title: 'Okami', platform: 'PS2' }]);
  });
});

describe('planImport', () => {
  it('skips titles already in the Library by title + type, ignoring case and spacing', () => {
    const existing = [libraryKey('Hades', 'game'), libraryKey('Dune', 'book')];
    const { add, skipped } = planImport([
      { title: 'hades', type: 'game' },
      { title: 'Dune', type: 'movie' },
      { title: 'Dune  ', type: 'book' },
      { title: 'Outer  Wilds', type: 'game' },
      { title: 'outer wilds', type: 'game' },
    ], existing);
    expect(add.map(a => `${a.type}:${a.title}`)).toEqual(['movie:Dune', 'game:Outer  Wilds']);
    expect(skipped.map(a => a.title)).toEqual(['hades', 'Dune  ', 'outer wilds']);
  });
});
