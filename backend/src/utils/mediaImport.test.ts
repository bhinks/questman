import { describe, expect, it } from 'vitest';
import { fillMissingDetails, libraryKey, parseImportList, pickDetails, planImport, splitCsvLine } from './mediaImport';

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

describe('parseImportList with a header', () => {
  const RANCOR = 'title,platform,genre,developer,publisher,release_date,players';

  it('reads the Rancor export columns by name', () => {
    expect(parseImportList(`${RANCOR}\nChrono Trigger,SNES,RPG,Square,Square,1995-03-11,1\n`)).toEqual([{
      title: 'Chrono Trigger', platform: 'SNES', genre: 'RPG', developer: 'Square', publisher: 'Square',
      releaseDate: '1995-03-11', players: '1',
    }]);
  });

  it('follows the header order, ignores unknown columns and skips empty cells', () => {
    expect(parseImportList('Players,Rating,Name,Genre,Platform\n1-4,E,"Mario Kart 64",Racing,N64\n,,Hades,,')).toEqual([
      { title: 'Mario Kart 64', platform: 'N64', genre: 'Racing', players: '1-4' },
      { title: 'Hades' },
    ]);
  });

  it('keeps quoted commas, and gives an unquoted title its stray commas back', () => {
    expect(parseImportList(`${RANCOR}\n"Warhammer 40,000: Boltgun",PC,"Shooter, Retro",Auroch Digital,Focus,2023,1\nHello, Neighbor,Xbox,Stealth,,,2017,1`)).toEqual([
      { title: 'Warhammer 40,000: Boltgun', platform: 'PC', genre: 'Shooter, Retro', developer: 'Auroch Digital', publisher: 'Focus', releaseDate: '2023', players: '1' },
      { title: 'Hello, Neighbor', platform: 'Xbox', genre: 'Stealth', releaseDate: '2017', players: '1' },
    ]);
  });

  it('treats a first line without a title column as data', () => {
    expect(parseImportList('Okami,PS2\nplatform,genre')).toEqual([
      { title: 'Okami', platform: 'PS2' },
      { title: 'platform', platform: 'genre' },
    ]);
  });
});

describe('details', () => {
  it('pickDetails drops blanks and squashes spacing', () => {
    expect(pickDetails({ platform: ' PC ', genre: '', players: 4 as unknown as string, developer: 'Big   Studio' }))
      .toEqual({ platform: 'PC', players: '4', developer: 'Big Studio' });
  });

  it('fillMissingDetails fills only what is missing', () => {
    const { meta, filled } = fillMissingDetails(
      { addedVia: 'import', platform: 'Switch', genre: ' ' },
      { platform: 'PC', genre: 'Roguelike', developer: 'Supergiant' },
    );
    expect(meta).toEqual({ addedVia: 'import', platform: 'Switch', genre: 'Roguelike', developer: 'Supergiant' });
    expect(filled).toEqual(['genre', 'developer']);
    expect(fillMissingDetails({ platform: 'PC' }, { platform: 'Mac' }).filled).toEqual([]);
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
