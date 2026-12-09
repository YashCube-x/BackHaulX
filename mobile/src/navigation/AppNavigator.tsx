import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { DefaultTheme, NavigationContainer } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { Ionicons } from '@expo/vector-icons';
import { useDriver } from '../context/DriverContext';
import { ActiveTripScreen } from '../screens/ActiveTripScreen';
import { BroadcastTripScreen } from '../screens/BroadcastTripScreen';
import { EarningsLedgerScreen } from '../screens/EarningsLedgerScreen';
import { LoginKycScreen } from '../screens/LoginKycScreen';
import { Colors } from '../theme/colors';

export type RootTabParamList = {
  Broadcast: undefined;
  ActiveTrip: undefined;
  Earnings: undefined;
  Account: undefined;
};

const Tab = createBottomTabNavigator<RootTabParamList>();

const AppTheme = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    background: Colors.bg,
    card: Colors.surface,
    text: Colors.textPrimary,
    border: Colors.border,
    primary: Colors.primary,
  },
};

export const AppNavigator: React.FC = () => {
  const { activeTrip, isMockMode, setMockMode } = useDriver();

  return (
    <NavigationContainer theme={AppTheme}>
      <Tab.Navigator
        initialRouteName="Account"
        screenOptions={({ route }) => ({
          headerStyle: {
            backgroundColor: Colors.ink,
          },
          headerTintColor: '#FFFFFF',
          headerTitleStyle: { fontWeight: '800', letterSpacing: 0.2 },
          headerRight: () => (
            <TouchableOpacity
              onPress={() => setMockMode(!isMockMode)}
              activeOpacity={0.85}
              style={[
                styles.demoPill,
                isMockMode ? styles.demoPillOn : styles.demoPillOff,
              ]}
            >
              <View
                style={[
                  styles.demoDot,
                  {
                    backgroundColor: isMockMode
                      ? Colors.emerald
                      : Colors.textMuted,
                  },
                ]}
              />
              <Text
                style={[
                  styles.demoPillText,
                  { color: isMockMode ? Colors.ink : '#FFFFFF' },
                ]}
              >
                Demo: {isMockMode ? 'ON' : 'OFF'}
              </Text>
            </TouchableOpacity>
          ),
          tabBarStyle: {
            backgroundColor: Colors.surface,
            borderTopColor: Colors.border,
            borderTopWidth: 1,
            height: 64,
            paddingBottom: 8,
            paddingTop: 6,
          },
          tabBarActiveTintColor: Colors.ink,
          tabBarInactiveTintColor: Colors.textMuted,
          tabBarLabelStyle: {
            fontSize: 11,
            fontWeight: '700',
          },
          tabBarIcon: ({ color, size, focused }) => {
            let iconName: keyof typeof Ionicons.glyphMap = 'ellipse';
            if (route.name === 'Broadcast') {
              iconName = focused ? 'radio' : 'radio-outline';
            } else if (route.name === 'ActiveTrip') {
              iconName = focused ? 'navigate-circle' : 'navigate-circle-outline';
            } else if (route.name === 'Earnings') {
              iconName = focused ? 'wallet' : 'wallet-outline';
            } else if (route.name === 'Account') {
              iconName = focused ? 'person-circle' : 'person-circle-outline';
            }
            return (
              <View
                style={
                  focused ? styles.activeIconWrap : undefined
                }
              >
                <Ionicons name={iconName} size={size} color={color} />
              </View>
            );
          },
        })}
      >
        <Tab.Screen name="Broadcast" options={{ title: 'Broadcast Trip' }}>
          {({ navigation }) => (
            <BroadcastTripScreen
              onNavigateToActiveTrip={() => navigation.navigate('ActiveTrip')}
            />
          )}
        </Tab.Screen>
        <Tab.Screen
          name="ActiveTrip"
          component={ActiveTripScreen}
          options={{
            title: 'Active Trip',
            tabBarBadge: activeTrip ? 'LIVE' : undefined,
            tabBarBadgeStyle: {
              backgroundColor: Colors.emerald,
              color: '#FFFFFF',
              fontSize: 9,
              fontWeight: '800',
            },
          }}
        />
        <Tab.Screen
          name="Earnings"
          component={EarningsLedgerScreen}
          options={{ title: 'Earnings' }}
        />
        <Tab.Screen
          name="Account"
          component={LoginKycScreen}
          options={{ title: 'Driver & KYC' }}
        />
      </Tab.Navigator>
    </NavigationContainer>
  );
};

const styles = StyleSheet.create({
  demoPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginRight: 14,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  demoPillOn: {
    backgroundColor: Colors.primary,
  },
  demoPillOff: {
    backgroundColor: '#1F2937',
    borderWidth: 1,
    borderColor: '#374151',
  },
  demoDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  demoPillText: {
    fontSize: 11,
    fontWeight: '800',
  },
  activeIconWrap: {
    backgroundColor: Colors.amberBg,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 2,
  },
});
