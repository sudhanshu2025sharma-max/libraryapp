import React from 'react';
import {SafeAreaProvider} from 'react-native-safe-area-context';
import {DialogProvider} from './src/components/AppDialog';
import {AppNavigator} from './src/navigation/AppNavigator';

export default function App() {
  return <SafeAreaProvider><DialogProvider><AppNavigator /></DialogProvider></SafeAreaProvider>;
}
