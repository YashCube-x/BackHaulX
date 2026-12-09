import React from 'react';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { DriverProvider } from './src/context/DriverContext';
import { AppNavigator } from './src/navigation/AppNavigator';

export default function App() {
  return (
    <SafeAreaProvider>
      <DriverProvider>
        <StatusBar style="dark" />
        <AppNavigator />
      </DriverProvider>
    </SafeAreaProvider>
  );
}
