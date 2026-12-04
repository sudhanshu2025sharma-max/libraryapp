/**
 * @format
 */

import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { Alert } from 'react-native';
import { AuthScreen } from '../src/features/auth/screens/AuthScreen';
import { MembershipScreen } from '../src/features/auth/screens/MembershipScreen';
import { HomeScreen } from '../src/screens/HomeScreen';
import App from '../App';
import { AppButton } from '../src/components/AppButton';
import { ScreenHeader } from '../src/components/ScreenHeader';

jest.setTimeout(20000);
jest.useFakeTimers();
afterEach(() => jest.clearAllTimers());
afterAll(() => jest.useRealTimers());

// Native document/browser modules are unrelated to this navigation smoke test.
jest.mock('react-native-pdf', () => 'Pdf');
jest.mock('react-native-webview', () => ({ WebView: 'WebView' }));
jest.mock('@react-native-documents/picker', () => ({
  pick: jest.fn(),
  types: {},
  isErrorWithCode: jest.fn(),
  errorCodes: {},
}));
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaProvider: ({ children }: { children: React.ReactNode }) => children,
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('../src/data/newArrivals', () => ({
  getArrivals: jest.fn().mockResolvedValue({ results: [], total: 0 }),
}));

test('guest can reach native Library Discovery from Home', async () => {
  let screen!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    screen = ReactTestRenderer.create(<App />);
  });
  await ReactTestRenderer.act(async () => {
    screen.root
      .findAllByType(AppButton)
      .find(button => /guest/i.test(button.props.label))!
      .props.onPress();
  });
  await ReactTestRenderer.act(async () => {
    screen.root
      .findAllByProps({
        accessibilityLabel: 'Search books, articles and journals',
      })[0]
      .props.onPress();
  });
  expect(screen.root.findByType(ScreenHeader).props.title).toBe(
    'Library Discovery',
  );
  await ReactTestRenderer.act(async () => screen.unmount());
});

test.each(['registration_required', 'pending', 'active'])(
  'sign-in routes %s before optional interests',
  async membership_status => {
    const prompt = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    let screen!: ReactTestRenderer.ReactTestRenderer;
    try {
      await ReactTestRenderer.act(async () => {
        screen = ReactTestRenderer.create(<App />);
      });
      await ReactTestRenderer.act(async () => {
        screen.root
          .findAllByType(AppButton)
          .find(button => /sign in/i.test(button.props.label))!
          .props.onPress();
      });
      await ReactTestRenderer.act(async () => {
        screen.root.findByType(AuthScreen).props.onSuccess({
          token: 'test',
          user: {
            membership_status,
            directory: {},
            personalization: { onboarding_status: 'pending' },
          },
        });
      });
      if (membership_status === 'active') {
        expect(screen.root.findByType(HomeScreen)).toBeDefined();
      } else {
        expect(
          screen.root.findByType(MembershipScreen).props.user.membership_status,
        ).toBe(membership_status);
      }
      if (membership_status === 'registration_required') {
        expect(prompt.mock.calls[0][2]?.map(button => button.text)).toEqual([
          'Continue as guest',
          'Create membership',
        ]);
      }
    } finally {
      prompt.mockRestore();
      await ReactTestRenderer.act(async () => screen.unmount());
    }
  },
);
