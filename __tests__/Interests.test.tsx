import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { TouchableOpacity } from 'react-native';
import { api, AcademicTerm, LibraryUser } from '../src/api';
import { InterestsScreen } from '../src/screens/InterestsScreen';
import { AppButton } from '../src/components/AppButton';

jest.mock('../src/api', () => ({ api: jest.fn() }));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
const mockApi = api as jest.Mock;
const subject: AcademicTerm = {
  id: 'fields/17',
  label: 'Computer Science',
  kind: 'subject',
  subject_id: null,
  description: '',
  keywords: [],
};
const user: LibraryUser = {
  id: 1,
  name: 'Student',
  email: 'student@example.test',
};
let screen: ReactTestRenderer.ReactTestRenderer;
const onDone = jest.fn();
beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
});
afterEach(async () => {
  if (screen) await act(async () => screen.unmount());
  jest.clearAllTimers();
  jest.useRealTimers();
});
async function press(label: string) {
  await act(async () =>
    screen.root
      .findAllByType(AppButton)
      .find(b => b.props.label === label)!
      .props.onPress(),
  );
}
async function flushLoad() {
  await act(async () => {
    jest.advanceTimersByTime(300);
  });
}

test('onboarding saves selected IDs without free-text topics or implicit history consent', async () => {
  mockApi.mockImplementation((path: string) =>
    Promise.resolve(
      path.includes('vocabulary')
        ? {
            results: path.includes('kind=subject') ? [subject] : [],
            count: 1,
            next_offset: null,
          }
        : {
            user: {
              ...user,
              personalization: { onboarding_status: 'completed' },
            },
          },
    ),
  );
  await act(async () => {
    screen = ReactTestRenderer.create(
      <InterestsScreen
        user={user}
        token="test"
        onDone={onDone}
        onBack={jest.fn()}
      />,
    );
  });
  await flushLoad();
  await act(async () =>
    screen.root
      .findAllByType(TouchableOpacity)
      .find(b => b.props.accessibilityRole === 'checkbox')!
      .props.onPress(),
  );
  await press('Continue');
  await flushLoad();
  await press('Review choices');
  await press('Save interests');
  const save = mockApi.mock.calls.find(([path]) => path === '/auth/interests/');
  expect(JSON.parse(save![1].body)).toEqual({
    subject_ids: ['fields/17'],
    topic_ids: [],
    alerts_enabled: false,
    history_enabled: false,
    onboarding_status: 'completed',
  });
  expect(onDone).toHaveBeenCalledTimes(1);
});

test('skip is persisted without enabling either preference', async () => {
  mockApi.mockResolvedValue({ user });
  await act(async () => {
    screen = ReactTestRenderer.create(
      <InterestsScreen
        user={user}
        token="test"
        onDone={onDone}
        onBack={jest.fn()}
      />,
    );
  });
  await act(async () =>
    screen.root
      .findAllByType(TouchableOpacity)
      .find(b => b.props.accessibilityLabel === 'Skip for now')!
      .props.onPress(),
  );
  expect(JSON.parse(mockApi.mock.calls[0][1].body)).toEqual({
    subject_ids: [],
    topic_ids: [],
    alerts_enabled: false,
    history_enabled: false,
    onboarding_status: 'skipped',
  });
  expect(onDone).toHaveBeenCalledWith(user);
});

test('failed save keeps the editor open and shows an error', async () => {
  mockApi.mockImplementation((path: string) =>
    path.includes('vocabulary')
      ? Promise.resolve({ results: [subject], count: 1, next_offset: null })
      : Promise.reject(new Error('Save failed')),
  );
  const existing: LibraryUser = {
    ...user,
    personalization: {
      subjects: [subject],
      topics: [],
      alerts_enabled: false,
      history_enabled: false,
      alert_frequency: 'instant',
      onboarding_status: 'completed',
    },
  };
  await act(async () => {
    screen = ReactTestRenderer.create(
      <InterestsScreen
        user={existing}
        token="test"
        onDone={onDone}
        onBack={jest.fn()}
      />,
    );
  });
  await flushLoad();
  await press('Continue');
  await flushLoad();
  await press('Review choices');
  await press('Save interests');
  expect(onDone).not.toHaveBeenCalled();
  expect(
    screen.root
      .findAll(node => node.props.accessibilityRole === 'alert')
      .some(node => node.props.children === 'Save failed'),
  ).toBe(true);
});

test('subjects start with eight choices and expansion is explicit', async () => {
  const subjects = Array.from({ length: 26 }, (_, index) => ({
    ...subject,
    id: `fields/${index}`,
    label: `Subject ${index}`,
  }));
  mockApi.mockResolvedValue({ results: subjects, count: 26 });
  await act(async () => {
    screen = ReactTestRenderer.create(
      <InterestsScreen
        user={user}
        token="test"
        onDone={onDone}
        onBack={jest.fn()}
      />,
    );
  });
  await flushLoad();
  const choices = () =>
    screen.root
      .findAllByType(TouchableOpacity)
      .filter(node => node.props.accessibilityRole === 'checkbox');
  expect(choices()).toHaveLength(8);
  await act(async () =>
    screen.root
      .findAllByType(TouchableOpacity)
      .find(
        node =>
          node.props.children?.[0]?.props?.children ===
          'Browse all 26 subjects',
      )!
      .props.onPress(),
  );
  expect(choices()).toHaveLength(26);
});

test('research suggestions use short areas without keyword lists or catalogue pagination', async () => {
  const areas: AcademicTerm[] = Array.from({ length: 8 }, (_, index) => ({
    ...subject,
    id: `subfields/${index}`,
    kind: 'area',
    subject_id: subject.id,
    label: `Area ${index}`,
    keywords: ['An excessively long and vague keyword phrase'],
  }));
  mockApi.mockImplementation((path: string) =>
    Promise.resolve({
      results: path.includes('kind=subject') ? [subject] : areas,
      count: 200,
    }),
  );
  const existing: LibraryUser = {
    ...user,
    personalization: {
      subjects: [subject],
      topics: [],
      onboarding_status: 'completed',
      alerts_enabled: false,
      history_enabled: false,
      alert_frequency: 'instant',
    },
  };
  await act(async () => {
    screen = ReactTestRenderer.create(
      <InterestsScreen
        user={existing}
        token="test"
        onDone={onDone}
        onBack={jest.fn()}
      />,
    );
  });
  await flushLoad();
  await press('Continue');
  await flushLoad();
  expect(
    screen.root
      .findAllByType(TouchableOpacity)
      .filter(node => node.props.accessibilityRole === 'checkbox'),
  ).toHaveLength(8);
  expect(
    screen.root.findAll(
      node =>
        node.props.children === 'An excessively long and vague keyword phrase',
    ),
  ).toHaveLength(0);
  expect(
    screen.root
      .findAllByType(AppButton)
      .some(button => button.props.label === 'More interests'),
  ).toBe(false);
});
