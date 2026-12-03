import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { TouchableOpacity } from 'react-native';
import { api } from '../src/api';
import {
  getFeed,
  updateFeedback,
  PersonalizedResource,
} from '../src/features/sdi/data';
import { ResourceCard } from '../src/features/sdi/ResourceCard';
import { ForYouScreen } from '../src/features/sdi/ForYouScreen';
import { NotificationsScreen } from '../src/features/sdi/NotificationsScreen';
jest.mock('../src/api', () => ({ api: jest.fn() }));
jest.mock('../src/features/sdi/data', () => ({
  getFeed: jest.fn(),
  updateFeedback: jest.fn(),
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
const resource: PersonalizedResource = {
  id: 'ebook:1',
  kind: 'ebook',
  source_id: 1,
  title: 'Machine learning',
  author: 'A. Author',
  description: '',
  url: 'https://example.test',
  reason: 'Because you follow Artificial Intelligence',
  fallback: false,
  saved: false,
  preference: 'neutral',
};
let screen: Renderer.ReactTestRenderer;
beforeEach(() => jest.clearAllMocks());
afterEach(async () => {
  if (screen) await act(async () => screen.unmount());
});

test('Save persists through the feedback endpoint and updates the card', async () => {
  const changed = jest.fn();
  (updateFeedback as jest.Mock).mockResolvedValue({
    ...resource,
    saved: true,
    reason: '',
  });
  await act(async () => {
    screen = Renderer.create(
      <ResourceCard
        resource={resource}
        token="test"
        onOpen={jest.fn()}
        onChange={changed}
      />,
    );
  });
  await act(async () =>
    screen.root
      .findAllByType(TouchableOpacity)
      .find(node => node.props.accessibilityLabel === 'Save Machine learning')!
      .props.onPress(),
  );
  expect(updateFeedback).toHaveBeenCalledWith('test', resource, {
    saved: true,
  });
  expect(changed).toHaveBeenCalledWith({ ...resource, saved: true });
});

test('Hide removes the resource and Undo restores recommendations', async () => {
  (getFeed as jest.Mock).mockResolvedValue({
    results: [resource],
    has_interests: true,
    indexing: false,
    unread_count: 0,
  });
  (updateFeedback as jest.Mock).mockResolvedValue(resource);
  await act(async () => {
    screen = Renderer.create(
      <ForYouScreen
        token="test"
        onBack={jest.fn()}
        onOpen={jest.fn()}
        onInterests={jest.fn()}
        onNotifications={jest.fn()}
      />,
    );
  });
  await act(async () =>
    screen.root
      .findByType(ResourceCard)
      .props.onChange({ ...resource, preference: 'hidden' }),
  );
  expect(screen.root.findAllByType(ResourceCard)).toHaveLength(0);
  await act(async () =>
    screen.root
      .findAllByType(TouchableOpacity)
      .find(node => node.props.children?.props?.children === 'Undo')!
      .props.onPress(),
  );
  expect(updateFeedback).toHaveBeenCalledWith(
    'test',
    { ...resource, preference: 'hidden' },
    { preference: 'neutral' },
  );
  expect(screen.root.findAllByType(ResourceCard)).toHaveLength(1);
});

test('failed feedback preserves the card and shows an error', async () => {
  (updateFeedback as jest.Mock).mockRejectedValue(new Error('Could not save'));
  const changed = jest.fn();
  await act(async () => {
    screen = Renderer.create(
      <ResourceCard
        resource={resource}
        token="test"
        onOpen={jest.fn()}
        onChange={changed}
      />,
    );
  });
  await act(async () =>
    screen.root
      .findAllByType(TouchableOpacity)
      .find(node => node.props.accessibilityLabel === 'Save Machine learning')!
      .props.onPress(),
  );
  expect(changed).not.toHaveBeenCalled();
  expect(
    screen.root.findAll(
      node =>
        node.props.accessibilityRole === 'alert' &&
        node.props.children === 'Could not save',
    ).length,
  ).toBeGreaterThan(0);
});

test('inbox groups resources and marks a group read only when opened', async () => {
  const mockApi = api as jest.Mock;
  mockApi.mockImplementation((path: string, options?: RequestInit) =>
    Promise.resolve(
      options?.method === 'PATCH'
        ? { read: true }
        : path === '/sdi/notifications/'
        ? {
            results: [
              {
                id: 1,
                count: 2,
                read: false,
                titles: ['Machine learning', 'AI'],
                created_at: '2026-12-01',
                updated_at: '2026-12-01',
              },
            ],
          }
        : { results: [resource], next_offset: null },
    ),
  );
  await act(async () => {
    screen = Renderer.create(
      <NotificationsScreen
        token="test"
        onBack={jest.fn()}
        onOpen={jest.fn()}
        onPreferences={jest.fn()}
      />,
    );
  });
  expect(
    mockApi.mock.calls.some(([, options]) => options?.method === 'PATCH'),
  ).toBe(false);
  await act(async () =>
    screen.root
      .findAllByType(TouchableOpacity)
      .find(
        node => node.props.accessibilityLabel === '2 new resources, unread',
      )!
      .props.onPress(),
  );
  expect(mockApi).toHaveBeenCalledWith(
    '/sdi/notifications/1/',
    { method: 'PATCH' },
    'test',
  );
  expect(screen.root.findAllByType(ResourceCard)).toHaveLength(1);
});

test('Why this exposes catalogue evidence and feedback preserves it', async () => {
  const match = {
    term_id: 'subfields/1702',
    term_label: 'Artificial Intelligence',
    method: 'title_phrase',
    evidence: 'Artificial Intelligence in Heat Transfer',
  };
  const item = { ...resource, match };
  const changed = jest.fn();
  (updateFeedback as jest.Mock).mockResolvedValue({
    ...resource,
    saved: true,
    match: null,
  });
  await act(async () => {
    screen = Renderer.create(
      <ResourceCard
        resource={item}
        token="test"
        onOpen={jest.fn()}
        onChange={changed}
      />,
    );
  });
  await act(async () =>
    screen.root
      .findAllByType(TouchableOpacity)
      .find(
        node =>
          node.props.accessibilityLabel ===
          `Why this resource? ${resource.reason}`,
      )!
      .props.onPress(),
  );
  expect(
    screen.root.findAll(node => node.props.children === match.evidence).length,
  ).toBeGreaterThan(0);
  await act(async () =>
    screen.root
      .findAllByType(TouchableOpacity)
      .find(node => node.props.accessibilityLabel === 'Save Machine learning')!
      .props.onPress(),
  );
  expect(changed.mock.calls[0][0].match).toEqual(match);
});

test('format filters describe this selection and can be reset', async () => {
  (getFeed as jest.Mock).mockResolvedValue({
    results: [resource],
    has_interests: true,
    indexing: false,
    unread_count: 0,
  });
  await act(async () => {
    screen = Renderer.create(
      <ForYouScreen
        token="test"
        onBack={jest.fn()}
        onOpen={jest.fn()}
        onInterests={jest.fn()}
        onNotifications={jest.fn()}
      />,
    );
  });
  await act(async () =>
    screen.root
      .findAllByType(TouchableOpacity)
      .find(node => node.props.accessibilityLabel === 'Library collection')!
      .props.onPress(),
  );
  expect(screen.root.findAllByType(ResourceCard)).toHaveLength(0);
  await act(async () =>
    screen.root
      .findAllByType(TouchableOpacity)
      .find(node => node.props.accessibilityLabel === 'All formats')!
      .props.onPress(),
  );
  expect(screen.root.findAllByType(ResourceCard)).toHaveLength(1);
});

test('reselecting the active shelf keeps loaded resources', async () => {
  (getFeed as jest.Mock).mockResolvedValue({
    results: [resource],
    has_interests: true,
    indexing: false,
    unread_count: 0,
  });
  await act(async () => {
    screen = Renderer.create(
      <ForYouScreen
        token="test"
        onBack={jest.fn()}
        onOpen={jest.fn()}
        onInterests={jest.fn()}
        onNotifications={jest.fn()}
      />,
    );
  });
  await act(async () =>
    screen.root
      .findAllByType(TouchableOpacity)
      .find(
        node =>
          node.props.accessibilityRole === 'tab' &&
          node.props.accessibilityState.selected,
      )!
      .props.onPress(),
  );
  expect(screen.root.findAllByType(ResourceCard)).toHaveLength(1);
  expect(getFeed).toHaveBeenCalledTimes(1);
});
