import { countLength, textSlicer } from '../libraries/helpers/src/utils/count.length';
import { schemeUrl, urlRegex } from '../libraries/helpers/src/utils/strip.links';

describe('preserve source-backed composer behavior', () => {
  test.each([
    ['threads', '👋🏽', 2],
    ['x', '👋🏽', 2],
    ['x', 'مرحبا', 5],
    ['x', 'e\u0301'.repeat(141), 141],
    ['x', 'x'.repeat(256) + ' https://example.com.', 281],
    ['other', '👋🏽', 4],
    ['x', 'https://example.com/this_is_a_long_url', 23],
    ['threads', 'مرحبا Postral', 13],
  ] as const)('%s counts %s', (service, input, length) => {
    expect(countLength(service, input)).toBe(length);
  });
  test('ordinary targets keep the requested end', () => {
    expect(textSlicer('threads', 40, 'a')).toEqual({start:0, end:40});
  });
  test('link parsing excludes mailbox names and punctuation', () => {
    expect('mail@example.com and example.org'.match(urlRegex())).toEqual(['example.org']);
    expect('(https://example.org/a).'.match(schemeUrl)?.[0]).toBe('https://example.org/a');
  });
});
