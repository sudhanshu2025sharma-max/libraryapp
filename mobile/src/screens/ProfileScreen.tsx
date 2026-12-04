import React, { useEffect, useState } from 'react';
import {
  Image,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  pick,
  types,
  isErrorWithCode,
  errorCodes,
} from '@react-native-documents/picker';
import { API_BASE, api, LibraryUser } from '../api';
import { AppText } from '../components/AppText';
import { AppButton } from '../components/AppButton';
import { TextField } from '../components/TextField';
import { Icon } from '../components/Icon';
import { colors } from '../theme';
type Props = {
  user: LibraryUser | null;
  token: string | null;
  onUpdate: (user: LibraryUser) => void;
  onSignUp: () => void;
  onSignOut: () => void;
  onMembership: () => void;
  onInterests: () => void;
};
const fields: Record<string, string> = {
  display_name: 'Display name',
  bio: 'About you',
  mobile_number: 'Mobile number',
  personal_email: 'Personal email',
  hostel_address: 'Hostel address',
  address: 'Permanent address',
  date_of_birth: 'Date of birth (YYYY-MM-DD)',
  gender: 'Gender',
};
const statuses: Record<string, string> = {
  active: 'Active membership',
  pending: 'Awaiting approval',
  approved_sync_pending: 'Approved, sync pending',
  correction: 'Correction requested',
  expired: 'Membership expired',
  registration_required: 'Membership not yet requested',
  rejected: 'Application not approved',
  validity_unconfirmed: 'Validity needs review',
};
export function ProfileScreen({
  user,
  token,
  onUpdate,
  onSignUp,
  onSignOut,
  onMembership,
  onInterests,
}: Props) {
  const safe = useSafeAreaInsets();
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<Record<string, string | boolean>>(
    user?.profile || {},
  );
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [photoError, setPhotoError] = useState(false);
  async function refresh() {
    if (!token) return;
    setRefreshing(true);
    try {
      const result = await api<{ user: LibraryUser }>('/auth/me/', {}, token);
      onUpdate(result.user);
      setForm(result.user.profile || {});
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to refresh.');
    } finally {
      setRefreshing(false);
    }
  }
  useEffect(() => {
    if (token) {
      let live = true;
      api<{ user: LibraryUser }>('/auth/me/', {}, token)
        .then(result => {
          if (live) {
            onUpdate(result.user);
            setForm(result.user.profile || {});
          }
        })
        .catch(() => {});
      return () => {
        live = false;
      };
    }
  }, [token, onUpdate]); // Refresh once when the account screen opens.
  async function save() {
    if (!token) return;
    setBusy(true);
    setError('');
    try {
      const payload = Object.fromEntries(
        Object.keys(fields).map(key => [key, form[key] || '']),
      );
      const result = await api<{ user: LibraryUser }>(
        '/auth/me/',
        {
          method: 'PATCH',
          body: JSON.stringify({
            ...payload,
            usage_consent: !!form.usage_consent,
          }),
        },
        token,
      );
      onUpdate(result.user);
      setForm(result.user.profile || {});
      setEditing(false);
      setSaved(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to save.');
    } finally {
      setBusy(false);
    }
  }
  async function photo() {
    if (!token) return;
    try {
      const [file] = await pick({ type: [types.images] });
      setBusy(true);
      setError('');
      const body = new FormData();
      body.append('file', {
        uri: file.uri,
        type: file.type || 'image/jpeg',
        name: file.name || 'photo.jpg',
      } as unknown as Blob);
      await api('/media/photo/upload/', { method: 'POST', body }, token);
      const result = await api<{ user: LibraryUser }>('/auth/me/', {}, token);
      onUpdate(result.user);
      setPhotoError(false);
    } catch (e) {
      if (!(isErrorWithCode(e) && e.code === errorCodes.OPERATION_CANCELED))
        setError(e instanceof Error ? e.message : 'Upload failed.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <ScrollView
      style={styles.fill}
      keyboardShouldPersistTaps="handled"
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={refresh}
          tintColor={colors.forest}
        />
      }
      contentContainerStyle={[styles.content, { paddingTop: safe.top + 20 }]}
    >
      <View style={styles.heading}>
        <AppText variant="title">Profile</AppText>
        {user && (
          <TouchableOpacity
            accessibilityLabel="Edit profile"
            onPress={() => {
              setForm(user.profile || {});
              setEditing(!editing);
              setSaved(false);
            }}
            style={styles.edit}
          >
            <Icon name="edit" size={20} color={colors.forest} />
            <AppText color="forest" variant="bodyMedium">
              {editing ? 'Cancel' : 'Edit'}
            </AppText>
          </TouchableOpacity>
        )}
      </View>
      {!user ? (
        <View style={styles.section}>
          <Icon name="user" size={40} color={colors.forest} />
          <AppText variant="section" style={styles.space}>
            Your library account
          </AppText>
          <AppText color="muted" style={styles.space}>
            Sign in to manage your membership and personal profile.
          </AppText>
          <AppButton label="Sign in with IIT Delhi" onPress={onSignUp} />
        </View>
      ) : (
        <>
          <View style={styles.identity}>
            <TouchableOpacity
              accessibilityLabel="Change profile photo"
              onPress={photo}
              disabled={busy}
              style={styles.avatar}
            >
              {user.files?.includes('photo') && !photoError ? (
                <Image
                  onError={() => setPhotoError(true)}
                  source={{
                    uri: `${API_BASE}/media/photo/?v=${encodeURIComponent(
                      user.photo_version || '',
                    )}`,
                    headers: { Authorization: `Token ${token}` },
                  }}
                  style={styles.photo}
                />
              ) : (
                <Icon name="user" size={40} color={colors.forest} />
              )}
              <View style={styles.camera}>
                <Icon name="camera" size={16} color="white" />
              </View>
            </TouchableOpacity>
            <AppText variant="section" style={styles.name}>
              {String(user.profile?.display_name || user.name)}
            </AppText>
            <AppText color="muted">{user.directory?.entry_number}</AppText>
            <View style={styles.badge}>
              <Icon
                name={user.borrowing_allowed ? 'check' : 'card'}
                size={16}
                color={colors.forest}
              />
              <AppText variant="caption" color="forest">
                {statuses[user.membership_status || ''] || 'Membership status'}
              </AppText>
            </View>
            {!!user.profile?.bio && (
              <AppText color="muted" style={styles.bio}>
                {String(user.profile.bio)}
              </AppText>
            )}
          </View>
          {!!error && (
            <AppText
              color="danger"
              accessibilityRole="alert"
              style={styles.space}
            >
              {error}
            </AppText>
          )}
          {saved && (
            <View style={styles.saved}>
              <Icon name="check" size={18} color={colors.forest} />
              <AppText color="forest">Profile updated</AppText>
            </View>
          )}
          {editing ? (
            <View style={styles.section}>
              <AppText variant="section" style={styles.space}>
                Edit your profile
              </AppText>
              {Object.entries(fields)
                .filter(([key]) => key !== 'gender')
                .map(([key, label]) => (
                  <TextField
                    key={key}
                    label={label}
                    multiline={['bio', 'hostel_address', 'address'].includes(
                      key,
                    )}
                    keyboardType={
                      key === 'mobile_number'
                        ? 'phone-pad'
                        : key === 'personal_email'
                        ? 'email-address'
                        : 'default'
                    }
                    value={String(form[key] || '')}
                    onChangeText={value => setForm({ ...form, [key]: value })}
                    placeholder={label}
                  />
                ))}
              <AppText variant="bodyMedium">Gender</AppText>
              <View style={styles.genderChoices}>
                {[
                  ['female', 'Female'],
                  ['male', 'Male'],
                  ['other', 'Other'],
                  ['prefer_not_to_say', 'Prefer not to say'],
                ].map(([value, label]) => (
                  <TouchableOpacity
                    key={value}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: form.gender === value }}
                    onPress={() => setForm({ ...form, gender: value })}
                    style={[
                      styles.genderOption,
                      form.gender === value && {
                        backgroundColor: colors.pale,
                        borderColor: colors.forest,
                      },
                    ]}
                  >
                    <AppText variant="caption">{label}</AppText>
                  </TouchableOpacity>
                ))}
              </View>
              <View style={styles.consent}>
                <View style={styles.flex}>
                  <AppText variant="bodyMedium">Usage statistics</AppText>
                  <AppText variant="caption" color="muted">
                    Optional reading activity tracking. Turn off at any time.
                  </AppText>
                </View>
                <Switch
                  value={!!form.usage_consent}
                  onValueChange={value =>
                    setForm({ ...form, usage_consent: value })
                  }
                  trackColor={{ true: colors.forest }}
                />
              </View>
              <AppButton label="Save changes" onPress={save} busy={busy} />
            </View>
          ) : (
            <>
              <TouchableOpacity
                style={styles.membership}
                onPress={onMembership}
              >
                <View style={styles.iconBox}>
                  <Icon name="card" color={colors.forest} />
                </View>
                <View style={styles.flex}>
                  <AppText variant="bodyMedium">Library membership</AppText>
                  <AppText color="muted" variant="caption">
                    {user.valid_till
                      ? `Valid until ${user.valid_till}`
                      : 'Application, status and documents'}
                  </AppText>
                </View>
                <Icon name="chevron" color={colors.muted} size={20} />
              </TouchableOpacity>
              <View style={styles.section}>
                <AppText variant="cardTitle">Institutional details</AppText>
                {[
                  ['Email', user.email],
                  ['Department', user.directory?.department],
                  ['Programme', user.directory?.course],
                ].map(([label, value]) => (
                  <View style={styles.row} key={label}>
                    <AppText color="muted">{label}</AppText>
                    <AppText style={styles.value}>
                      {value || 'Not provided'}
                    </AppText>
                  </View>
                ))}
                <AppText variant="caption" color="muted">
                  Contact RSD for changes to verified institutional details.
                </AppText>
              </View>
              <View style={styles.section}>
                <AppText variant="cardTitle">Personal details</AppText>
                {[
                  'mobile_number',
                  'personal_email',
                  'hostel_address',
                  'address',
                  'date_of_birth',
                  'gender',
                ].map(key => (
                  <View style={styles.row} key={key}>
                    <AppText color="muted">{fields[key]}</AppText>
                    <AppText style={styles.value}>
                      {String(user.profile?.[key] || 'Not added').replace(
                        /_/g,
                        ' ',
                      )}
                    </AppText>
                  </View>
                ))}
              </View>
              <View style={styles.section}>
                <AppText variant="cardTitle">Your interests</AppText>
                <AppText color="muted" style={styles.space}>
                  {user.personalization?.subjects.length
                    ? user.personalization.subjects
                        .map(term => term.display_label || term.label)
                        .join(' · ')
                    : 'Choose subjects to personalize your library.'}
                </AppText>
                {!!user.personalization?.topics.length && (
                  <AppText color="muted" style={styles.space}>
                    {user.personalization.topics
                      .map(term => term.display_label || term.label)
                      .join(' · ')}
                  </AppText>
                )}
                <AppButton
                  outline
                  label="Manage interests and privacy"
                  onPress={onInterests}
                />
              </View>
            </>
          )}
          <TouchableOpacity
            accessibilityRole="button"
            onPress={onSignOut}
            style={styles.signout}
          >
            <Icon name="logout" size={21} color={colors.danger} />
            <AppText color="danger" variant="bodyMedium">
              Sign out
            </AppText>
          </TouchableOpacity>
        </>
      )}
    </ScrollView>
  );
}
const styles = StyleSheet.create({
  flex: { flex: 1 },
  fill: { flex: 1, backgroundColor: colors.cream },
  content: { paddingHorizontal: 20, paddingBottom: 115 },
  heading: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 24,
  },
  edit: { flexDirection: 'row', gap: 7, alignItems: 'center', padding: 10 },
  identity: {
    alignItems: 'center',
    padding: 24,
    backgroundColor: 'white',
    borderRadius: 24,
  },
  avatar: {
    width: 92,
    height: 92,
    borderRadius: 46,
    backgroundColor: colors.pale,
    alignItems: 'center',
    justifyContent: 'center',
  },
  photo: { width: 92, height: 92, borderRadius: 46 },
  camera: {
    position: 'absolute',
    right: -2,
    bottom: 0,
    padding: 7,
    backgroundColor: colors.forest,
    borderRadius: 20,
    borderWidth: 3,
    borderColor: 'white',
  },
  name: { marginTop: 18, marginBottom: 5, textAlign: 'center' },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.pale,
    padding: 9,
    borderRadius: 9,
    marginTop: 15,
  },
  bio: { marginTop: 16, textAlign: 'center' },
  section: {
    backgroundColor: 'white',
    padding: 20,
    borderRadius: 18,
    marginTop: 16,
  },
  row: {
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
    gap: 5,
    marginBottom: 10,
  },
  value: { fontWeight: '500' },
  space: { marginVertical: 14 },
  membership: {
    backgroundColor: 'white',
    borderRadius: 18,
    padding: 18,
    marginTop: 16,
    flexDirection: 'row',
    gap: 14,
    alignItems: 'center',
  },
  iconBox: { padding: 12, backgroundColor: colors.pale, borderRadius: 13 },
  consent: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'center',
    marginVertical: 20,
  },
  genderChoices: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 12,
  },
  genderOption: {
    padding: 12,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 10,
  },
  signout: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  saved: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 14,
    marginTop: 16,
    backgroundColor: colors.pale,
    borderRadius: 12,
  },
});
