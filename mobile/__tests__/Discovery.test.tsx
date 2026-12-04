import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { Image, TextInput } from 'react-native';
import { ApiError } from '../src/api';
import { AppButton } from '../src/components/AppButton';
import { AppText } from '../src/components/AppText';
import { ScreenHeader } from '../src/components/ScreenHeader';
import { DialogProvider } from '../src/components/AppDialog';
import {
  DiscoveryScreen,
  STALE_MESSAGE,
} from '../src/features/discovery/DiscoveryScreen';
import {
  DiscoveryPage,
  getDiscovery,
  getDiscoveryAvailability,
  getKohaBook,
  getKohaBookAvailability,
} from '../src/features/discovery/data';
import { useDiscovery } from '../src/features/discovery/useDiscovery';

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('../src/features/discovery/data', () => ({
  getDiscovery: jest.fn(),
  getDiscoveryAvailability: jest.fn(),
  getKohaBook: jest.fn(),
  getKohaBookAvailability: jest.fn(),
}));
jest.mock('react-native-webview', () => ({
  __esModule: true,
  default: 'WebView',
}));

const search = getDiscovery as jest.MockedFunction<typeof getDiscovery>;
const availability = getDiscoveryAvailability as jest.MockedFunction<
  typeof getDiscoveryAvailability
>;
const getBook = getKohaBook as jest.MockedFunction<typeof getKohaBook>;
const getCopies = getKohaBookAvailability as jest.MockedFunction<
  typeof getKohaBookAvailability
>;
const page: DiscoveryPage = {
  query: 'python',
  page: 1,
  total: 11,
  results: [
    {
      id: 'book-1',
      title: 'Python',
      authors: ['A. Reader'],
      year: '2026',
      publisher: null,
      resource_type: 'Book',
      category: 'book',
      source_title: null,
      isbns: [],
      issns: [],
      doi: null,
      description: null,
      full_text: null,
      in_holdings: true,
      holdings_notes: [],
      url: null,
    },
  ],
  pagination: {
    current_page: 1,
    total_pages: 2,
    has_next: true,
    has_previous: false,
  },
  meta: {
    cached: true,
    stale: true,
    source: 'summon',
    cached_at: '2026-11-23T00:00:00Z',
    cache_expires_at: '2026-11-23T06:00:00Z',
  },
};

jest.setTimeout(20000);
const mounted: TestRenderer.ReactTestRenderer[] = [];
beforeEach(() => {
  search.mockReset();
  availability.mockReset();
  availability.mockResolvedValue({ results: [] });
  getBook.mockReset();
  getCopies.mockReset();
});

test('cards show only title, author, cover and status; the whole card opens details', async () => {
  const item = {
    ...page.results[0],
    koha_id: 1,
    cover_url: '/api/discovery/books/1/cover/?v=2',
    publisher: 'Hidden publisher',
    description: 'Hidden abstract',
    isbns: ['1234567890'],
    url: 'https://example.test/book',
  };
  search.mockResolvedValue({ ...page, results: [item] });
  getBook.mockResolvedValue({
    ...item,
    details: {},
    catalogue_updated_at: null,
  });
  getCopies.mockRejectedValue(new Error('offline'));
  const screen = await renderScreen();
  await submit(screen, 'python');
  expect(renderedText(screen)).toContain('A. Reader');
  expect(renderedText(screen)).not.toContain('Hidden publisher');
  expect(renderedText(screen)).not.toContain('Hidden abstract');
  expect(renderedText(screen)).not.toContain('1234567890');
  await act(async () => {
    screen.root
      .findAll(
        node =>
          node.props.accessibilityLabel === 'View details for Python' &&
          typeof node.props.onPress === 'function',
      )[0]
      .props.onPress();
  });
  expect(screen.root.findByType(ScreenHeader).props.title).toBe('Book details');
  const cover = screen.root
    .findAllByType(Image)
    .find(image => image.props.accessibilityLabel === 'Cover of Python')!;
  expect(cover.props.source.uri).toBe(
    'http://10.17.9.161:8787/api/discovery/books/1/cover/?v=2',
  );
  expect(cover.props.resizeMode).toBe('contain');
  await act(async () => {
    cover.props.onError();
  });
  expect(
    screen.root
      .findAllByType(Image)
      .filter(image => image.props.accessibilityLabel === 'Cover of Python'),
  ).toHaveLength(0);
  expect(renderedText(screen)).toContain('Python');
  const link = screen.root
    .findAllByType(AppButton)
    .find(button => button.props.label === 'Open resource')!;
  await act(async () => {
    link.props.onPress();
  });
  const web = screen.root.findByType('WebView' as React.ElementType);
  expect(web.props.source.uri).toBe('https://example.test/book');
  expect(
    web.props.onShouldStartLoadWithRequest({
      url: 'mailto:someone@example.test',
    }),
  ).toBe(false);
});

test('copy-status failure preserves successfully loaded search cards', async () => {
  search.mockResolvedValue(page);
  availability.mockRejectedValue(new Error('Koha unavailable'));
  const screen = await renderScreen();
  await submit(screen, 'python');
  expect(renderedText(screen)).toContain('Python');
  expect(renderedText(screen)).toContain('Availability not confirmed');
  expect(renderedText(screen)).not.toContain('Discovery unavailable');
});

test('Koha book details load saved metadata and refresh only availability, then preserve the search', async () => {
  search.mockResolvedValue({
    ...page,
    meta: { ...page.meta, source: 'koha', stale: false },
    results: [{ ...page.results[0], id: 'koha:1', koha_id: 1 }],
  });
  getBook.mockResolvedValue({
    ...page.results[0],
    id: 'koha:1',
    koha_id: 1,
    publisher: 'Academic Press',
    details: {
      edition_statement: 'Second edition',
      publication_place: 'Delhi',
    },
    catalogue_updated_at: null,
  });
  getCopies.mockResolvedValue({
    status: 'available',
    label: 'Available in library',
    source: 'koha',
    checked_at: '2026-11-25T10:00:00Z',
    cached: false,
    stale: false,
    total_copies: 2,
    available_copies: 1,
    items: [
      {
        status: 'available',
        label: 'Available',
        location: 'Central Library',
        call_number: '005.13 PYT',
        due_date: null,
        display: null,
      },
    ],
  });
  const screen = await renderScreen();
  await submit(screen, 'python');
  await act(async () => {
    screen.root
      .findAll(
        node =>
          node.props.accessibilityLabel === 'View details for Python' &&
          typeof node.props.onPress === 'function',
      )[0]
      .props.onPress();
  });
  expect(screen.root.findByType(ScreenHeader).props.title).toBe('Book details');
  expect(renderedText(screen)).toContain('Second edition');
  expect(renderedText(screen)).toContain('Academic Press');
  expect(renderedText(screen)).toContain('005.13 PYT');
  expect(getBook).toHaveBeenCalledTimes(1);
  expect(getBook.mock.calls[0][0]).toBe(1);
  await act(async () => {
    screen.root
      .findAllByType(AppButton)
      .find(button => button.props.label === 'Refresh availability')!
      .props.onPress();
  });
  expect(getCopies).toHaveBeenCalledTimes(2);
  expect(getBook).toHaveBeenCalledTimes(1);
  await act(async () => {
    screen.root.findByType(ScreenHeader).props.onBack();
  });
  expect(screen.root.findByType(TextInput).props.value).toBe('python');
  expect(search).toHaveBeenCalledTimes(1);
});

test('Koha availability outage leaves book details readable', async () => {
  search.mockResolvedValue({
    ...page,
    results: [{ ...page.results[0], koha_id: 1 }],
  });
  getBook.mockResolvedValue({
    ...page.results[0],
    koha_id: 1,
    details: { edition_statement: 'Second edition' },
    catalogue_updated_at: null,
  });
  getCopies.mockRejectedValue(new Error('Koha could not be reached.'));
  const screen = await renderScreen();
  await submit(screen, 'python');
  await act(async () => {
    screen.root
      .findAll(
        node =>
          node.props.accessibilityLabel === 'View details for Python' &&
          typeof node.props.onPress === 'function',
      )[0]
      .props.onPress();
  });
  expect(renderedText(screen)).toContain('Second edition');
  expect(renderedText(screen)).toContain('Koha could not be reached.');
  expect(getBook).toHaveBeenCalledTimes(1);
});
afterEach(async () => {
  await act(async () => {
    mounted.splice(0).forEach(screen => screen.unmount());
  });
});

function renderedText(screen: TestRenderer.ReactTestRenderer) {
  return screen.root
    .findAllByType(AppText)
    .map(node =>
      React.Children.toArray(node.props.children)
        .filter(child => typeof child === 'string' || typeof child === 'number')
        .join(''),
    )
    .join('\n');
}

async function renderScreen(onSignIn = jest.fn(), token?: string) {
  let screen!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    screen = TestRenderer.create(
      <DialogProvider>
        <DiscoveryScreen onBack={jest.fn()} onSignIn={onSignIn} token={token} />
      </DialogProvider>,
    );
  });
  mounted.push(screen);
  return screen;
}

async function submit(screen: TestRenderer.ReactTestRenderer, value: string) {
  await act(async () => {
    screen.root.findByType(TextInput).props.onChangeText(value);
  });
  await act(async () => {
    screen.root.findByType(TextInput).props.onSubmitEditing();
  });
}

test('submits natively, shows stale banner, and moves to the next page', async () => {
  search.mockResolvedValue(page);
  const screen = await renderScreen();
  await submit(screen, 'python');
  expect(search).toHaveBeenCalledWith(
    'python',
    1,
    expect.anything(),
    undefined,
  );
  expect(renderedText(screen)).toContain(STALE_MESSAGE);
  expect(renderedText(screen)).toContain('Availability not confirmed');
  await act(async () => {
    screen.root
      .findAllByType(AppButton)
      .find(b => b.props.label === 'Next')!
      .props.onPress();
  });
  expect(search).toHaveBeenLastCalledWith(
    'python',
    2,
    expect.anything(),
    undefined,
  );
  await act(async () => screen.unmount());
});

test('typing and invalid short input do not send upstream requests', async () => {
  const screen = await renderScreen();
  await act(async () => {
    screen.root.findByType(TextInput).props.onChangeText('p');
  });
  expect(search).not.toHaveBeenCalled();
  await act(async () => {
    screen.root.findByType(TextInput).props.onSubmitEditing();
  });
  expect(search).not.toHaveBeenCalled();
  expect(renderedText(screen)).toContain('between 2 and 200');
  await act(async () => screen.unmount());
});

test('429 displays the exact server message and sign-in action without retrying', async () => {
  const message =
    'Too many requests. Please wait a moment or sign in for unlimited access.';
  search.mockRejectedValue(new ApiError(message, 429, '30'));
  const onSignIn = jest.fn();
  const screen = await renderScreen(onSignIn);
  await submit(screen, 'python');
  expect(renderedText(screen)).toContain(message);
  expect(search).toHaveBeenCalledTimes(1);
  await act(async () => {
    screen.root
      .findAllByType(AppButton)
      .find(b => b.props.label === 'Sign in')!
      .props.onPress();
  });
  expect(onSignIn).toHaveBeenCalledTimes(1);
  expect(search).toHaveBeenCalledTimes(1);
  await act(async () => screen.unmount());
});

test('outage is an error state rather than a successful empty list', async () => {
  search.mockRejectedValue(
    new ApiError('Library discovery is temporarily unavailable.', 503),
  );
  const screen = await renderScreen();
  await submit(screen, 'python');
  const rendered = renderedText(screen);
  expect(rendered).toContain('Discovery unavailable');
  expect(rendered).not.toContain('No resources found');
  await act(async () => screen.unmount());
});

test('successful zero-result search displays the empty state', async () => {
  search.mockResolvedValue({
    ...page,
    results: [],
    total: 0,
    meta: { ...page.meta, stale: false },
  });
  const screen = await renderScreen();
  await submit(screen, 'unknown');
  expect(renderedText(screen)).toContain('No resources found');
  await act(async () => screen.unmount());
});

test('new queries cancel old requests, ignore late responses, and prevent duplicates', async () => {
  let latest!: ReturnType<typeof useDiscovery>;
  function Harness() {
    latest = useDiscovery('member-token');
    return null;
  }
  let screen!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    screen = TestRenderer.create(<Harness />);
  });
  let resolveFirst!: (result: DiscoveryPage) => void;
  let resolveSecond!: (result: DiscoveryPage) => void;
  search.mockImplementationOnce(
    () =>
      new Promise(resolve => {
        resolveFirst = resolve;
      }),
  );
  search.mockImplementationOnce(
    () =>
      new Promise(resolve => {
        resolveSecond = resolve;
      }),
  );
  let first!: Promise<void>;
  let second!: Promise<void>;
  await act(async () => {
    first = latest.load('python');
  });
  const oldSignal = search.mock.calls[0][2];
  await act(async () => {
    await latest.load('python');
  });
  expect(search).toHaveBeenCalledTimes(1);
  await act(async () => {
    second = latest.load('physics');
  });
  expect(oldSignal.aborted).toBe(true);
  await act(async () => {
    resolveSecond({ ...page, query: 'physics' });
    await second;
  });
  await act(async () => {
    resolveFirst(page);
    await first;
  });
  expect(latest.data?.query).toBe('physics');
  expect(search.mock.calls[1][3]).toBe('member-token');
  await act(async () => screen.unmount());
});
