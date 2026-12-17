import { describe, expect, it } from 'vitest';
import {
  LIMITS,
  MESSAGES,
  TAG_PATTERN,
  normaliseTags,
  productName,
  slugify,
  validateDonePatch,
  validateNewTodo,
} from './index';

describe('slugify', () => {
  it('lower-cases and joins words with dashes', () => {
    expect(slugify('Hello, World!')).toBe('hello-world');
  });

  it('drops accents', () => {
    expect(slugify('Crème brûlée')).toBe('creme-brulee');
  });
});

describe('constants', () => {
  it('names the product and holds the limits from CONSTRAINTS.md', () => {
    expect(productName).toBe('Tagged Todos');
    expect(LIMITS).toEqual({
      maxTodos: 50,
      maxTextLength: 200,
      maxTags: 5,
      maxTagLength: 20,
      maxBodyBytes: 4096,
    });
  });

  it('has the fixed error messages', () => {
    expect(MESSAGES.listFull).toBe('The list is full (50 todos). Delete one first.');
    expect(MESSAGES.tooLarge).toBe('Requests can be at most 4 KB.');
    expect(MESSAGES.todoNotFound).toBe("That todo doesn't exist any more.");
    expect(MESSAGES.routeNotFound).toBe('No such API route.');
    expect(MESSAGES.internal).toBe('Something went wrong. Try again.');
    expect(MESSAGES.network).toBe("Couldn't reach the server. Try again.");
  });

  it('TAG_PATTERN accepts 1-20 of a-z, 0-9, - starting with a letter or digit', () => {
    expect(TAG_PATTERN.test('a')).toBe(true);
    expect(TAG_PATTERN.test('0-9')).toBe(true);
    expect(TAG_PATTERN.test('a'.repeat(20))).toBe(true);
    expect(TAG_PATTERN.test('a'.repeat(21))).toBe(false);
    expect(TAG_PATTERN.test('-a')).toBe(false);
    expect(TAG_PATTERN.test('A')).toBe(false);
    expect(TAG_PATTERN.test('')).toBe(false);
  });
});

describe('normaliseTags', () => {
  it('splits a string on commas, lower-cases, drops empties and duplicates', () => {
    expect(normaliseTags('Home, work, home,')).toEqual(['home', 'work']);
  });

  it('normalises an array, keeping first-seen order', () => {
    expect(normaliseTags([' Work ', 'HOME', 'work', ''])).toEqual(['work', 'home']);
  });

  it('never rejects: returns an empty list for nothing', () => {
    expect(normaliseTags('')).toEqual([]);
    expect(normaliseTags([])).toEqual([]);
  });
});

describe('validateNewTodo', () => {
  const shape = 'Send a JSON object with text and tags.';
  const fail = (input: unknown) => validateNewTodo(input);

  it('returns the cleaned todo', () => {
    expect(
      validateNewTodo({ text: '  Buy milk  ', tags: ['Home', 'home', ' Shop '], extra: 1 }),
    ).toEqual({
      ok: true,
      value: { text: 'Buy milk', tags: ['home', 'shop'] },
    });
  });

  it('accepts no tags', () => {
    expect(validateNewTodo({ text: 'x', tags: [] })).toEqual({
      ok: true,
      value: { text: 'x', tags: [] },
    });
  });

  it.each([
    ['null', null],
    ['a string', 'text'],
    ['an array', []],
    ['a number', 3],
    ['missing text', { tags: [] }],
    ['text not a string', { text: 1, tags: [] }],
    ['missing tags', { text: 'x' }],
    ['tags a string', { text: 'x', tags: 'a,b' }],
    ['tags holding a non-string', { text: 'x', tags: ['a', 2] }],
  ])('rejects %s with the shape message', (_name, input) => {
    expect(fail(input)).toEqual({ ok: false, message: shape });
  });

  it('rejects text that is empty after trimming', () => {
    expect(fail({ text: '   ', tags: [] })).toEqual({
      ok: false,
      message: 'Write something for the todo.',
    });
  });

  it('accepts 200 characters and rejects 201', () => {
    expect(fail({ text: 'a'.repeat(200), tags: [] }).ok).toBe(true);
    expect(fail({ text: ` ${'a'.repeat(200)} `, tags: [] }).ok).toBe(true);
    expect(fail({ text: 'a'.repeat(201), tags: [] })).toEqual({
      ok: false,
      message: 'A todo can be at most 200 characters.',
    });
  });

  it('accepts 0 and 5 tags and rejects 6', () => {
    expect(fail({ text: 'x', tags: ['a', 'b', 'c', 'd', 'e'] }).ok).toBe(true);
    expect(fail({ text: 'x', tags: ['a', 'b', 'c', 'd', 'e', 'f'] })).toEqual({
      ok: false,
      message: 'A todo can have at most 5 tags.',
    });
  });

  it('counts tags after normalising', () => {
    expect(fail({ text: 'x', tags: ['a', 'A', 'b', 'c', 'd', 'e', ''] }).ok).toBe(true);
  });

  it('rejects a bad tag, naming it', () => {
    expect(fail({ text: 'x', tags: ['ok', 'no way'] })).toEqual({
      ok: false,
      message:
        'Tag "no way" must be 1–20 letters, digits or hyphens, starting with a letter or digit.',
    });
    expect(fail({ text: 'x', tags: ['-lead'] }).ok).toBe(false);
  });

  it('accepts a 20-character tag and rejects a 21-character one', () => {
    expect(fail({ text: 'x', tags: ['a'.repeat(20)] }).ok).toBe(true);
    expect(fail({ text: 'x', tags: ['a'.repeat(21)] })).toEqual({
      ok: false,
      message: `Tag "${'a'.repeat(21)}" must be 1–20 letters, digits or hyphens, starting with a letter or digit.`,
    });
  });

  it('reports the first failing rule: text before tags, count before pattern', () => {
    expect(fail({ text: '', tags: ['!'] })).toMatchObject({
      message: 'Write something for the todo.',
    });
    expect(fail({ text: 'a'.repeat(201), tags: ['!'] })).toMatchObject({
      message: 'A todo can be at most 200 characters.',
    });
    expect(fail({ text: 'x', tags: ['!', 'b', 'c', 'd', 'e', 'f'] })).toMatchObject({
      message: 'A todo can have at most 5 tags.',
    });
    expect(fail({ text: '', tags: 'bad' })).toMatchObject({ message: shape });
  });
});

describe('validateDonePatch', () => {
  const message = 'Send a JSON object with done set to true or false.';

  it('accepts true and false and ignores extra fields', () => {
    expect(validateDonePatch({ done: true, x: 1 })).toEqual({ ok: true, value: { done: true } });
    expect(validateDonePatch({ done: false })).toEqual({ ok: true, value: { done: false } });
  });

  it.each([
    ['null', null],
    ['a string', 'done'],
    ['an array', [true]],
    ['missing done', {}],
    ['done a string', { done: 'true' }],
    ['done a number', { done: 1 }],
  ])('rejects %s', (_name, input) => {
    expect(validateDonePatch(input)).toEqual({ ok: false, message });
  });
});
