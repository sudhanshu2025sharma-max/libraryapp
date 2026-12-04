import React, { useState } from 'react';
import { Alert, StatusBar, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api, AuthResult, LibraryUser } from '../api';
import { BottomTabs, Tab } from '../components/BottomTabs';
import { useDialog } from '../components/AppDialog';
import { Arrival } from '../data/newArrivals';
import { Ebook } from '../data/ebooks';
import { colors } from '../theme';
import { ActivityScreen } from '../screens/ActivityScreen';
import { AuthScreen } from '../features/auth/screens/AuthScreen';
import { MembershipScreen } from '../features/auth/screens/MembershipScreen';
import { ExploreScreen } from '../screens/ExploreScreen';
import { EResourcesScreen } from '../screens/EResourcesScreen';
import { EbookDetailScreen } from '../screens/EbookDetailScreen';
import { ResourceWebScreen } from '../screens/ResourceWebScreen';
import { HomeScreen } from '../screens/HomeScreen';
import { NewArrivalDetailScreen } from '../screens/NewArrivalDetailScreen';
import { NewArrivalsScreen } from '../screens/NewArrivalsScreen';
import { ProfileScreen } from '../screens/ProfileScreen';
import { InterestsScreen } from '../screens/InterestsScreen';
import { WelcomeScreen } from '../screens/WelcomeScreen';
import { ForYouScreen } from '../features/sdi/ForYouScreen';
import { NotificationsScreen } from '../features/sdi/NotificationsScreen';
import { PersonalizedDetailScreen } from '../features/sdi/PersonalizedDetailScreen';
import { PersonalizedResource } from '../features/sdi/data';
import { DiscoveryScreen } from '../features/discovery/DiscoveryScreen';

type Route =
  | 'forYou'
  | 'notifications'
  | 'personalizedDetail'
  | 'interests'
  | 'membership'
  | 'welcome'
  | 'signin'
  | 'signup'
  | 'tabs'
  | 'arrivals'
  | 'detail'
  | 'ebooks'
  | 'ebookDetail'
  | 'discovery'
  | 'web';

export function AppNavigator() {
  const safe = useSafeAreaInsets();
  const { showDialog } = useDialog();
  const [route, setRoute] = useState<Route>('welcome');
  const [resource, setResource] = useState<PersonalizedResource | null>(null);
  const [resourceBack, setResourceBack] = useState<Route>('tabs');
  const [webBack, setWebBack] = useState<Route>('ebookDetail');
  const [tab, setTab] = useState<Tab>('Home');
  const [user, setUser] = useState<LibraryUser | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [book, setBook] = useState<Arrival | null>(null);
  const [ebook, setEbook] = useState<Ebook | null>(null);
  const [webLink, setWebLink] = useState<{ url: string; title: string } | null>(
    null,
  );
  const [detailBack, setDetailBack] = useState<'tabs' | 'arrivals'>('arrivals');

  function enter(result?: AuthResult) {
    setUser(result?.user || null);
    setToken(result?.token || null);
    setTab('Home');
    if (!result || result.user.membership_status === 'active') {
      setRoute('tabs');
      return;
    }

    setRoute('membership');
    if (
      result.user.membership_status === 'registration_required' &&
      route !== 'signup'
    ) {
      Alert.alert(
        'No active library membership',
        'Would you like to apply for membership or browse as a guest?',
        [
          {
            text: 'Continue as guest',
            onPress: () => {
              void api('/auth/logout/', { method: 'POST' }, result.token).catch(
                () => {},
              );
              enter();
            },
          },
          { text: 'Create membership', onPress: () => setRoute('membership') },
        ],
        { cancelable: false },
      );
    }
  }

  async function signOut() {
    if (token) {
      try {
        await api('/auth/logout/', { method: 'POST' }, token);
      } catch {
        showDialog({
          title: 'Signed out locally',
          message:
            'The server could not be reached. Your local session has been cleared.',
        });
      }
    }
    setUser(null);
    setToken(null);
    setRoute('welcome');
  }

  function openBook(value: Arrival, back: 'tabs' | 'arrivals') {
    setBook(value);
    setDetailBack(back);
    setRoute('detail');
  }

  function openResource(value: PersonalizedResource, back: Route) {
    setResource(value);
    setResourceBack(back);
    setRoute('personalizedDetail');
  }
  let screen: React.ReactNode;
  if (route === 'welcome')
    screen = (
      <WelcomeScreen
        onSignIn={() => setRoute('signin')}
        onSignUp={() => setRoute('signup')}
        onGuest={() => enter()}
      />
    );
  else if (route === 'signin' || route === 'signup')
    screen = (
      <AuthScreen
        key={route}
        mode={route}
        onBack={() => setRoute('welcome')}
        onSwitch={() => setRoute(route === 'signin' ? 'signup' : 'signin')}
        onSuccess={enter}
      />
    );
  else if (route === 'forYou' && token)
    screen = (
      <ForYouScreen
        token={token}
        onBack={() => setRoute('tabs')}
        onOpen={value => openResource(value, 'forYou')}
        onInterests={() => setRoute('interests')}
        onNotifications={() => setRoute('notifications')}
      />
    );
  else if (route === 'notifications' && token)
    screen = (
      <NotificationsScreen
        token={token}
        onBack={() => setRoute('tabs')}
        onOpen={value => openResource(value, 'notifications')}
        onPreferences={() => setRoute('interests')}
      />
    );
  else if (route === 'personalizedDetail' && resource && token)
    screen = (
      <PersonalizedDetailScreen
        resource={resource}
        token={token}
        onBack={() => setRoute(resourceBack)}
        onWeb={(url, title) => {
          setWebLink({ url, title });
          setWebBack('personalizedDetail');
          setRoute('web');
        }}
      />
    );
  else if (route === 'interests' && user && token)
    screen = (
      <InterestsScreen
        user={user}
        token={token}
        onBack={() => setRoute('tabs')}
        onDone={updated => {
          setUser(updated);
          setRoute('tabs');
        }}
      />
    );
  else if (route === 'membership' && user && token)
    screen = (
      <MembershipScreen
        key={user.membership_status}
        user={user}
        token={token}
        onUpdate={setUser}
        onContinue={() => setRoute('tabs')}
      />
    );
  else if (route === 'discovery')
    screen = (
      <DiscoveryScreen
        token={token || undefined}
        onBack={() => setRoute('tabs')}
        onSignIn={() => setRoute('signin')}
      />
    );
  else if (route === 'arrivals')
    screen = (
      <NewArrivalsScreen
        onBack={() => setRoute('tabs')}
        onBook={value => openBook(value, 'arrivals')}
      />
    );
  else if (route === 'detail' && book)
    screen = (
      <NewArrivalDetailScreen book={book} onBack={() => setRoute(detailBack)} />
    );
  else if (route === 'ebooks')
    screen = (
      <EResourcesScreen
        onBack={() => setRoute('tabs')}
        onBook={value => {
          setEbook(value);
          setRoute('ebookDetail');
        }}
      />
    );
  else if (route === 'ebookDetail' && ebook)
    screen = (
      <EbookDetailScreen
        book={ebook}
        onBack={() => setRoute('ebooks')}
        onOpen={(url, title) => {
          setWebBack('ebookDetail');
          setWebLink({ url, title });
          setRoute('web');
        }}
      />
    );
  else if (route === 'web' && webLink)
    screen = (
      <ResourceWebScreen
        url={webLink.url}
        title={webLink.title}
        onClose={() => setRoute(webBack)}
      />
    );
  else if (tab === 'Home')
    screen = (
      <HomeScreen
        user={user}
        token={token}
        onForYou={() => setRoute('forYou')}
        onInterests={() => setRoute('interests')}
        onNotifications={() => setRoute('notifications')}
        onResource={value => openResource(value, 'tabs')}
        onTab={setTab}
        onArrivals={() => setRoute('arrivals')}
        onEbooks={() => setRoute('ebooks')}
        onDiscovery={() => setRoute('discovery')}
        onBook={value => openBook(value, 'tabs')}
      />
    );
  else if (tab === 'Explore')
    screen = (
      <ExploreScreen
        onDiscovery={() => setRoute('discovery')}
        onArrivals={() => setRoute('arrivals')}
        onEbooks={() => setRoute('ebooks')}
      />
    );
  else if (tab === 'Activity')
    screen = <ActivityScreen user={user} onSignIn={() => setRoute('signin')} />;
  else
    screen = (
      <ProfileScreen
        token={token}
        onUpdate={setUser}
        user={user}
        onSignUp={() => setRoute('signup')}
        onSignOut={signOut}
        onMembership={() => setRoute('membership')}
        onInterests={() => setRoute('interests')}
      />
    );

  return (
    <View style={styles.fill}>
      <StatusBar backgroundColor={colors.cream} barStyle="dark-content" />
      {screen}
      {route === 'tabs' && (
        <BottomTabs
          selected={tab}
          onSelect={setTab}
          bottomInset={safe.bottom}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.cream },
});
