import { describe, expect, it } from 'vitest';
import { budget, day, folk, readEuros, when } from './format';

describe('budget', () => {
  it.each([
    [4000, 9000, '€4k–9k'],
    [10000, 20000, '€10k–20k'],
    [300, 80, '€80–300'],
    [120, null, '~€120'],
    [null, 35000, '~€35k'],
    [1250, null, '~€1.3k'],
    [1000, 1010, '~€1k'],
    [0, 300, '€0–300'],
    [null, null, ''],
  ])('%s and %s is %s', (diyEur, contractorEur, text) =>
    expect(budget({ diyEur, contractorEur, diyBy: 'person', contractorBy: 'person' })).toBe(text));

  it.each([
    [4000, 'claude', 9000, 'claude', '(€4k–9k)'],
    [4000, 'person', 9000, 'claude', '€4k–(9k)'],
    [4000, 'claude', 9000, 'person', '(€4k)–9k'],
    [9000, 'claude', 4000, 'person', '€4k–(9k)'],
    [null, 'claude', 35000, 'claude', '(~€35k)'],
    [120, 'person', null, 'claude', '~€120'],
    [1000, 'person', 1010, 'claude', '~€1k'],
    [1000, 'claude', 1010, 'claude', '(~€1k)'],
  ] as const)('puts Claude’s in parentheses: %s by %s, %s by %s', (diyEur, diyBy, contractorEur, contractorBy, text) =>
    expect(budget({ diyEur, diyBy, contractorEur, contractorBy })).toBe(text));
});

describe('readEuros', () => {
  it.each([
    ['1200', 1200], ['1,200', 1200], ['1.200', 1200], ['1 200', 1200], ['1.2k', 1200], ['1,2k', 1200], ['€1200', 1200], ['1200 €', 1200], ['12,50', 13],
    ['1,234,567', 1234567], ['10K', 10000], ['1.250k', 1250], ['0', 0], ['', null], ['  ', null], ['abc', undefined], ['-5', undefined], ['1-2k', undefined], ['99999999', undefined],
  ])('%s', (typed, value) => expect(readEuros(typed)).toBe(value));
});

it('writes dates and seasons', () => {
  expect(day('2027-01-15', new Date('2027-06-01'))).toBe('15 January');
  expect(day('2028-01-15', new Date('2027-06-01'))).toBe('15 January 2028');
  expect(when({ targetDate: null, bestSeason: 'autumn' })).toBe('Best in autumn');
  expect(when({ targetDate: '2031-03-02', bestSeason: 'spring' })).toBe('By 2 March 2031, best in spring');
  expect(when({ targetDate: null, bestSeason: null })).toBe('No date');
});

it('says who it’s for', () => {
  expect(folk({ owner: 'boris', helpers: ['boris', 'mui', 'contractor'], contractorLabel: 'Roofer' })).toBe('Boris’s project, with Mui and a roofer');
  expect(folk({ owner: null, helpers: ['boris', 'mui', 'contractor'], contractorLabel: 'Electrician' })).toBe('No owner yet, with Boris, Mui and an electrician');
  expect(folk({ owner: 'mui', helpers: [], contractorLabel: null })).toBe('Mui’s project');
});
