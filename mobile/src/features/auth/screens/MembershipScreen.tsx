import React, { useMemo, useState } from 'react';
import {
  Modal,
  ScrollView,
  StatusBar,
  StyleSheet,
  Switch,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Pdf from 'react-native-pdf';
import {
  pick,
  types,
  isErrorWithCode,
  errorCodes,
} from '@react-native-documents/picker';
import { API_BASE, api, LibraryUser } from '../../../api';
import { AppText } from '../../../components/AppText';
import { AppButton } from '../../../components/AppButton';
import { TextField } from '../../../components/TextField';
import { Icon } from '../../../components/Icon';
import { colors } from '../../../theme';

const statuses: Record<string, string> = {
  pending: 'Pending approval',
  correction: 'Information needs correction',
  rejected: 'Registration not approved',
  approved_sync_pending: 'Account approved, Koha sync pending',
  expired: 'Membership expired',
  active: 'Membership active',
  validity_unconfirmed: 'Membership validity needs review',
};

const MONTHS = [
  { num: '01', short: 'Jan' },
  { num: '02', short: 'Feb' },
  { num: '03', short: 'Mar' },
  { num: '04', short: 'Apr' },
  { num: '05', short: 'May' },
  { num: '06', short: 'Jun' },
  { num: '07', short: 'Jul' },
  { num: '08', short: 'Aug' },
  { num: '09', short: 'Sep' },
  { num: '10', short: 'Oct' },
  { num: '11', short: 'Nov' },
  { num: '12', short: 'Dec' },
];

export function MembershipScreen({
  user,
  token,
  onUpdate,
  onContinue,
}: {
  user: LibraryUser;
  token: string;
  onUpdate: (user: LibraryUser) => void;
  onContinue: () => void;
}) {
  const safe = useSafeAreaInsets();
  const [details, setDetails] = useState<Record<string, string>>(
    user.registration || user.directory || {},
  );
  const [step, setStep] = useState(0);
  const [files, setFiles] = useState<string[]>(user.files || []);
  const [uploading, setUploading] = useState('');
  const [pdf, setPdf] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const form = ['registration_required', 'correction'].includes(
    user.membership_status || '',
  );

  function updateField(key: string, value: string) {
    setDetails(current => ({ ...current, [key]: value }));
    if (error) {
      setError('');
    }
  }

  async function upload(kind: 'photo' | 'signature') {
    setError('');
    try {
      const [file] = await pick({
        type: [types.images],
        allowMultiSelection: false,
      });
      if (file.size && file.size > 5 * 1024 * 1024)
        throw new Error('Choose an image smaller than 5 MB.');
      setUploading(kind);
      const data = new FormData();
      data.append('file', {
        uri: file.uri,
        type: file.type || 'image/jpeg',
        name: file.name || `${kind}.jpg`,
      } as unknown as Blob);
      await api(
        `/media/${kind}/upload/`,
        { method: 'POST', body: data },
        token,
      );
      setFiles(current => [...current.filter(item => item !== kind), kind]);
    } catch (e) {
      if (!(isErrorWithCode(e) && e.code === errorCodes.OPERATION_CANCELED))
        setError(
          e instanceof Error ? e.message : 'Upload failed. Please retry.',
        );
    } finally {
      setUploading('');
    }
  }

  function nextStep() {
    const keys =
      step === 0
        ? [
            'full_name',
            'email',
            'department',
            'course',
            'entry_number',
            'user_id',
          ]
        : [
            'mobile_number',
            'date_of_birth',
            'gender',
            'hostel_address',
            'address',
            'personal_email',
          ];
    if (keys.some(key => !details[key]?.trim())) {
      setError('Complete all fields on this step before continuing.');
      return;
    }
    setError('');
    setStep(current => current + 1);
  }

  async function submit() {
    setBusy(true);
    setError('');
    try {
      const result = await api<{ user: LibraryUser }>(
        form ? '/auth/register/' : '/auth/me/',
        form
          ? { method: 'POST', body: JSON.stringify({ ...details, confirmed }) }
          : {},
        token,
      );
      onUpdate(result.user);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Please try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
      style={styles.fill}
      contentContainerStyle={[
        styles.content,
        { paddingTop: safe.top + 14, paddingBottom: safe.bottom + 24 },
      ]}
    >
      <StatusBar barStyle="dark-content" backgroundColor={colors.surface} />

      {/* Compact Top Header */}
      <View style={styles.topHeader}>
        <View style={styles.titleBlock}>
          <AppText variant="tiny" color="forest">
            LIBRARY MEMBERSHIP
          </AppText>
          <AppText variant="section" style={styles.headerTitle}>
            {form
              ? 'Complete your library pass'
              : statuses[user.membership_status || ''] || 'Membership status'}
          </AppText>
        </View>

        {form && (
          <View style={styles.stepPillBadge}>
            <AppText variant="tiny" color="forest">
              STEP {step + 1}/3
            </AppText>
          </View>
        )}
      </View>

      {/* Live Preview Pass Card (Updates as user fills the form) */}
      <LiveMembershipPassCard
        form={form}
        user={user}
        details={details}
        files={files}
      />

      {/* Staff Comment Alert (if any) */}
      {!!user.comment && (
        <View style={styles.commentBanner}>
          <View style={styles.commentStripe} />
          <AppText variant="caption" style={styles.flex}>
            {user.comment}
          </AppText>
        </View>
      )}

      {form ? (
        <CompactMembershipForm
          step={step}
          setStep={index => {
            setStep(index);
            setError('');
          }}
          details={details}
          updateField={updateField}
          files={files}
          uploading={uploading}
          upload={upload}
          confirmed={confirmed}
          setConfirmed={setConfirmed}
        />
      ) : (
        <View style={styles.statusNoticeCard}>
          <AppText color="muted" variant="caption">
            {user.membership_status === 'active'
              ? 'Your library membership is active. View your account or continue browsing.'
              : user.membership_status === 'expired'
              ? 'Your membership has expired. Contact RSD to renew your library access.'
              : 'Browse the library while your membership is being processed. Borrowing becomes available after activation.'}
          </AppText>
          <AppText variant="caption" color="forest" style={styles.supportEmail}>
            Assistance: rsd@library.iitd.ac.in
          </AppText>
        </View>
      )}

      {/* Error Message */}
      {!!error && (
        <View style={styles.errorBanner}>
          <AppText color="danger" variant="caption" accessibilityRole="alert">
            {error}
          </AppText>
        </View>
      )}

      {/* Side-by-Side Action Buttons (Eliminates vertical button stacking) */}
      <View style={styles.bottomActionsWrap}>
        {form ? (
          <View style={styles.buttonRow}>
            <View style={styles.halfCol}>
              {step > 0 ? (
                <AppButton
                  label="Previous"
                  onPress={() => {
                    setStep(current => current - 1);
                    setError('');
                  }}
                  outline
                  style={styles.compactBtn}
                />
              ) : (
                <AppButton
                  label="Browse library"
                  onPress={onContinue}
                  outline
                  style={styles.compactBtn}
                />
              )}
            </View>

            <View style={styles.halfCol}>
              {step < 2 ? (
                <AppButton
                  label="Next step"
                  onPress={nextStep}
                  style={styles.compactBtn}
                />
              ) : (
                <AppButton
                  label="Submit"
                  disabled={
                    !confirmed ||
                    !files.includes('photo') ||
                    !files.includes('signature') ||
                    !!uploading
                  }
                  busy={busy}
                  onPress={submit}
                  style={styles.compactBtn}
                />
              )}
            </View>
          </View>
        ) : (
          <View style={styles.buttonRow}>
            <View style={styles.halfCol}>
              <AppButton
                label="Browse library"
                onPress={onContinue}
                outline
                style={styles.compactBtn}
              />
            </View>
            <View style={styles.halfCol}>
              <AppButton
                label="Refresh status"
                busy={busy}
                onPress={submit}
                style={styles.compactBtn}
              />
            </View>
          </View>
        )}

        {/* Secondary Row if PDF or Browse is needed on Step 1/2 */}
        {((user.files || []).includes('membership_form') ||
          (form && step > 0)) && (
          <View style={styles.buttonRow}>
            {(user.files || []).includes('membership_form') && (
              <View style={styles.halfCol}>
                <AppButton
                  label="Application PDF"
                  onPress={() => setPdf(true)}
                  outline
                  style={styles.compactBtn}
                />
              </View>
            )}
            {form && step > 0 && (
              <View style={styles.halfCol}>
                <AppButton
                  label="Browse library"
                  onPress={onContinue}
                  outline
                  style={styles.compactBtn}
                />
              </View>
            )}
          </View>
        )}
      </View>

      {/* Application PDF Modal */}
      <Modal
        visible={pdf}
        onRequestClose={() => setPdf(false)}
        animationType="slide"
      >
        <View style={[styles.pdfModal, { paddingTop: safe.top + 12 }]}>
          <View style={styles.pdfTopBar}>
            <AppText variant="bodyMedium">Application PDF</AppText>
            <AppButton
              label="Close"
              onPress={() => setPdf(false)}
              outline
              style={styles.compactBtn}
            />
          </View>
          <Pdf
            style={styles.pdf}
            trustAllCerts={false}
            source={{
              uri: `${API_BASE}/media/membership_form/`,
              headers: { Authorization: `Token ${token}` },
              cache: false,
            }}
            onError={() => {
              setPdf(false);
              setError('Unable to load the application PDF. Please retry.');
            }}
          />
        </View>
      </Modal>
    </ScrollView>
  );
}

/* --- Live Updating Mini IIT Delhi Pass Card --- */
function LiveMembershipPassCard({
  form,
  user,
  details,
  files,
}: {
  form: boolean;
  user: LibraryUser;
  details: Record<string, string>;
  files: string[];
}) {
  const displayName = details.full_name || user.name || 'IIT Delhi Member';
  const displaySub =
    details.department && details.course
      ? `${details.department} · ${details.course}`
      : details.email || user.email || 'Central Library';
  const displayId = details.entry_number || details.user_id || 'PASS';

  return (
    <View style={styles.passCard}>
      <View style={styles.passTopAccent} />
      <View style={styles.passRow}>
        <View style={styles.passAvatarBox}>
          <Icon
            name={files.includes('photo') ? 'card' : 'book'}
            size={24}
            color="white"
          />
        </View>

        <View style={styles.flex}>
          <AppText variant="bodyMedium" color="surface">
            {displayName}
          </AppText>
          <AppText variant="caption" color="pale">
            {displaySub}
          </AppText>
        </View>

        <View style={styles.passRightBadge}>
          <AppText variant="tiny" color="surface">
            {form ? displayId : (user.membership_status || 'MEMBER').toUpperCase()}
          </AppText>
        </View>
      </View>

      <View style={styles.passBottomStrip}>
        <View style={styles.passCheckItem}>
          <View
            style={[
              styles.statusDot,
              {
                backgroundColor: files.includes('photo')
                  ? '#10B981'
                  : 'rgba(255,255,255,0.35)',
              },
            ]}
          />
          <AppText variant="tiny" color="pale">
            Photo {files.includes('photo') ? 'Ready' : 'Pending'}
          </AppText>
        </View>

        <View style={styles.passCheckItem}>
          <View
            style={[
              styles.statusDot,
              {
                backgroundColor: files.includes('signature')
                  ? '#10B981'
                  : 'rgba(255,255,255,0.35)',
              },
            ]}
          />
          <AppText variant="tiny" color="pale">
            Signature {files.includes('signature') ? 'Ready' : 'Pending'}
          </AppText>
        </View>

        {!!user.valid_till && (
          <AppText variant="tiny" color="surface">
            Valid: {user.valid_till}
          </AppText>
        )}
      </View>
    </View>
  );
}

/* --- Compact 2-Column Form + Date Picker --- */
function CompactMembershipForm({
  step,
  setStep,
  details,
  updateField,
  files,
  uploading,
  upload,
  confirmed,
  setConfirmed,
}: {
  step: number;
  setStep: (s: number) => void;
  details: Record<string, string>;
  updateField: (key: string, value: string) => void;
  files: string[];
  uploading: string;
  upload: (kind: 'photo' | 'signature') => void;
  confirmed: boolean;
  setConfirmed: (v: boolean) => void;
}) {
  const [dobModalOpen, setDobModalOpen] = useState(false);

  return (
    <View style={styles.formContainer}>
      {/* Segmented Step Bar */}
      <View style={styles.stepsBar}>
        {['1. Directory', '2. Personal', '3. Documents'].map((label, index) => {
          const active = step === index;
          const done = index < step;
          return (
            <TouchableOpacity
              key={label}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              onPress={() => {
                if (index < step) {
                  setStep(index);
                }
              }}
              style={[
                styles.stepTab,
                active && styles.stepTabActive,
                done && styles.stepTabDone,
              ]}
            >
              <AppText
                variant="caption"
                color={active ? 'forest' : done ? 'ink' : 'muted'}
                style={styles.stepTabText}
              >
                {label}
              </AppText>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* STEP 0: DIRECTORY (Compact 2-Column Grid) */}
      {step === 0 && (
        <View style={styles.stepCard}>
          <TextField
            label="Full name"
            value={details.full_name || ''}
            placeholder="Full name"
            onChangeText={v => updateField('full_name', v)}
          />
          <TextField
            label="Institutional email"
            keyboardType="email-address"
            value={details.email || ''}
            placeholder="user@iitd.ac.in"
            onChangeText={v => updateField('email', v)}
          />

          {/* Side-by-Side Row 1: Department + Course */}
          <View style={styles.twoColRow}>
            <View style={styles.halfCol}>
              <TextField
                label="Department"
                value={details.department || ''}
                placeholder="e.g. CSE"
                onChangeText={v => updateField('department', v)}
              />
            </View>
            <View style={styles.halfCol}>
              <TextField
                label="Course / Prog."
                value={details.course || ''}
                placeholder="e.g. B.Tech"
                onChangeText={v => updateField('course', v)}
              />
            </View>
          </View>

          {/* Side-by-Side Row 2: Entry Number + User ID */}
          <View style={styles.twoColRow}>
            <View style={styles.halfCol}>
              <TextField
                label="Entry No. / Emp ID"
                value={details.entry_number || ''}
                placeholder="Entry number"
                onChangeText={v => updateField('entry_number', v)}
              />
            </View>
            <View style={styles.halfCol}>
              <TextField
                label="User ID"
                value={details.user_id || ''}
                placeholder="Kerberos ID"
                onChangeText={v => updateField('user_id', v)}
              />
            </View>
          </View>
        </View>
      )}

      {/* STEP 1: PERSONAL DETAILS (With Interactive Date Picker) */}
      {step === 1 && (
        <View style={styles.stepCard}>
          {/* Side-by-Side: Mobile Number + Date of Birth Picker */}
          <View style={styles.twoColRow}>
            <View style={styles.halfCol}>
              <TextField
                label="Mobile number"
                keyboardType="phone-pad"
                value={details.mobile_number || ''}
                placeholder="10-digit mobile"
                onChangeText={v => updateField('mobile_number', v)}
              />
            </View>

            {/* Interactive Date of Birth Selector Field */}
            <View style={styles.halfCol}>
              <AppText variant="caption" color="ink" style={styles.customFieldLabel}>
                Date of birth
              </AppText>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Select Date of birth"
                activeOpacity={0.75}
                onPress={() => setDobModalOpen(true)}
                style={[
                  styles.dobPickerTrigger,
                  !!details.date_of_birth && styles.dobPickerTriggerFilled,
                ]}
              >
                <AppText
                  variant="body"
                  color={details.date_of_birth ? 'ink' : 'muted'}
                >
                  {details.date_of_birth || 'Select DOB'}
                </AppText>
                <View style={styles.calendarBadge}>
                  <AppText variant="tiny" color="forest">
                    PICK
                  </AppText>
                </View>
              </TouchableOpacity>
            </View>
          </View>

          {/* Compact Side-by-Side Gender Pills */}
          <View style={styles.compactGroup}>
            <AppText variant="caption" color="ink" style={styles.customFieldLabel}>
              Gender
            </AppText>
            <View style={styles.genderRow}>
              {[
                ['female', 'Female'],
                ['male', 'Male'],
                ['other', 'Other'],
                ['prefer_not_to_say', 'Prefer not'],
              ].map(([value, label]) => {
                const selected = details.gender === value;
                return (
                  <TouchableOpacity
                    key={value}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: selected }}
                    onPress={() => updateField('gender', value)}
                    style={[
                      styles.genderChip,
                      selected && styles.genderChipSelected,
                    ]}
                  >
                    <AppText
                      variant="caption"
                      color={selected ? 'forest' : 'ink'}
                      style={selected ? styles.boldText : undefined}
                    >
                      {label}
                    </AppText>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          {/* Hostel Address + 1-Tap "Not applicable" Quick Chip */}
          <View style={styles.quickFillHeader}>
            <AppText variant="caption" color="muted">
              Hostel resident?
            </AppText>
            <TouchableOpacity
              onPress={() => updateField('hostel_address', 'Not applicable')}
              style={styles.naQuickChip}
            >
              <AppText variant="tiny" color="forest">
                Tap if Not applicable
              </AppText>
            </TouchableOpacity>
          </View>
          <TextField
            label="Hostel address"
            value={details.hostel_address || ''}
            placeholder="Hostel & room (or Not applicable)"
            onChangeText={v => updateField('hostel_address', v)}
          />

          {/* Side-by-Side or Compact Personal Email & Permanent Address */}
          <TextField
            label="Personal email"
            keyboardType="email-address"
            value={details.personal_email || ''}
            placeholder="Personal email address"
            onChangeText={v => updateField('personal_email', v)}
          />

          <TextField
            label="Permanent address"
            multiline
            value={details.address || ''}
            placeholder="Full permanent address"
            onChangeText={v => updateField('address', v)}
          />

          {/* Built-in Date of Birth Picker Modal */}
          <DateOfBirthPickerModal
            visible={dobModalOpen}
            initialValue={details.date_of_birth}
            onClose={() => setDobModalOpen(false)}
            onSelect={formattedDate => {
              updateField('date_of_birth', formattedDate);
              setDobModalOpen(false);
            }}
          />
        </View>
      )}

      {/* STEP 2: DOCUMENTS (Side-by-Side Photo & Signature Cards) */}
      {step === 2 && (
        <View style={styles.stepCard}>
          <AppText variant="caption" color="muted" style={styles.uploadIntro}>
            Upload clear JPEG or PNG images (max 5 MB each).
          </AppText>

          {/* Side-by-Side Upload Cards */}
          <View style={styles.twoColRow}>
            {(['photo', 'signature'] as const).map(kind => {
              const isDone = files.includes(kind);
              return (
                <View
                  key={kind}
                  style={[
                    styles.uploadSquareCard,
                    isDone && styles.uploadSquareCardDone,
                  ]}
                >
                  <View
                    style={[
                      styles.uploadIconCircle,
                      isDone && styles.uploadIconCircleDone,
                    ]}
                  >
                    <Icon
                      name={kind === 'photo' ? 'card' : 'book'}
                      size={22}
                      color={isDone ? colors.forest : colors.muted}
                    />
                  </View>

                  <AppText variant="bodyMedium">
                    {kind === 'photo' ? 'Photo' : 'Signature'}
                  </AppText>

                  <View
                    style={[
                      styles.miniStatusPill,
                      isDone ? styles.miniStatusDone : styles.miniStatusPending,
                    ]}
                  >
                    <AppText
                      variant="tiny"
                      color={isDone ? 'forest' : 'muted'}
                    >
                      {isDone ? 'UPLOADED ✓' : 'REQUIRED'}
                    </AppText>
                  </View>

                  <View style={styles.fullWidthBtn}>
                    <AppButton
                      label={isDone ? 'Replace' : 'Upload'}
                      busy={uploading === kind}
                      disabled={!!uploading}
                      onPress={() => upload(kind)}
                      outline
                      style={styles.compactBtn}
                    />
                  </View>
                </View>
              );
            })}
          </View>

          {/* Confirmation Switch Card */}
          <TouchableOpacity
            activeOpacity={0.8}
            onPress={() => setConfirmed(!confirmed)}
            style={[
              styles.confirmBox,
              confirmed && styles.confirmBoxChecked,
            ]}
          >
            <Switch
              accessibilityLabel="Confirm information is valid and authentic"
              value={confirmed}
              onValueChange={setConfirmed}
              trackColor={{ false: colors.line, true: colors.forest }}
            />
            <AppText variant="caption" style={styles.flex}>
              I confirm that all the above information is valid and authentic.
            </AppText>
          </TouchableOpacity>
        </View>
      )}
    </View>
  );
}

/* --- Pure React Native Date of Birth Picker Modal (YYYY-MM-DD) --- */
function DateOfBirthPickerModal({
  visible,
  initialValue,
  onClose,
  onSelect,
}: {
  visible: boolean;
  initialValue?: string;
  onClose: () => void;
  onSelect: (dateStr: string) => void;
}) {
  const parsed = useMemo(() => {
    if (initialValue && /^\d{4}-\d{2}-\d{2}$/.test(initialValue)) {
      const [y, m, d] = initialValue.split('-');
      return { year: y, month: m, day: d };
    }
    return { year: '2003', month: '01', day: '15' };
  }, [initialValue]);

  const [year, setYear] = useState(parsed.year);
  const [month, setMonth] = useState(parsed.month);
  const [day, setDay] = useState(parsed.day);

  const years = useMemo(() => {
    const currentYear = new Date().getFullYear();
    const list: string[] = [];
    for (let y = currentYear - 15; y >= 1950; y--) {
      list.push(String(y));
    }
    return list;
  }, []);

  const daysInMonth = useMemo(() => {
    const y = parseInt(year, 10) || 2000;
    const m = parseInt(month, 10) || 1;
    const total = new Date(y, m, 0).getDate();
    const list: string[] = [];
    for (let d = 1; d <= total; d++) {
      list.push(d < 10 ? `0${d}` : String(d));
    }
    return list;
  }, [year, month]);

  const safeDay = daysInMonth.includes(day) ? day : daysInMonth[daysInMonth.length - 1];

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={styles.modalBackdrop}>
        <View style={styles.dobSheet}>
          <View style={styles.dobSheetHeader}>
            <View>
              <AppText variant="tiny" color="forest">
                SELECT DATE OF BIRTH
              </AppText>
              <AppText variant="section">
                {year}-{month}-{safeDay}
              </AppText>
            </View>
            <TouchableOpacity onPress={onClose} style={styles.closeChip}>
              <AppText variant="caption" color="muted">
                Cancel
              </AppText>
            </TouchableOpacity>
          </View>

          {/* 3-Column Scrollable Selector: Year | Month | Day */}
          <View style={styles.pickerColumnsRow}>
            {/* Year Column */}
            <View style={styles.pickerCol}>
              <AppText variant="tiny" color="muted" style={styles.colHeader}>
                YEAR
              </AppText>
              <ScrollView
                showsVerticalScrollIndicator={false}
                style={styles.colScroll}
              >
                {years.map(y => {
                  const active = y === year;
                  return (
                    <TouchableOpacity
                      key={y}
                      onPress={() => setYear(y)}
                      style={[
                        styles.pickerItem,
                        active && styles.pickerItemActive,
                      ]}
                    >
                      <AppText
                        variant="bodyMedium"
                        color={active ? 'surface' : 'ink'}
                      >
                        {y}
                      </AppText>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </View>

            {/* Month Column */}
            <View style={styles.pickerCol}>
              <AppText variant="tiny" color="muted" style={styles.colHeader}>
                MONTH
              </AppText>
              <ScrollView
                showsVerticalScrollIndicator={false}
                style={styles.colScroll}
              >
                {MONTHS.map(m => {
                  const active = m.num === month;
                  return (
                    <TouchableOpacity
                      key={m.num}
                      onPress={() => setMonth(m.num)}
                      style={[
                        styles.pickerItem,
                        active && styles.pickerItemActive,
                      ]}
                    >
                      <AppText
                        variant="bodyMedium"
                        color={active ? 'surface' : 'ink'}
                      >
                        {m.short} ({m.num})
                      </AppText>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </View>

            {/* Day Column */}
            <View style={styles.pickerCol}>
              <AppText variant="tiny" color="muted" style={styles.colHeader}>
                DAY
              </AppText>
              <ScrollView
                showsVerticalScrollIndicator={false}
                style={styles.colScroll}
              >
                {daysInMonth.map(d => {
                  const active = d === safeDay;
                  return (
                    <TouchableOpacity
                      key={d}
                      onPress={() => setDay(d)}
                      style={[
                        styles.pickerItem,
                        active && styles.pickerItemActive,
                      ]}
                    >
                      <AppText
                        variant="bodyMedium"
                        color={active ? 'surface' : 'ink'}
                      >
                        {d}
                      </AppText>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </View>
          </View>

          <AppButton
            label={`Confirm ${year}-${month}-${safeDay}`}
            onPress={() => onSelect(`${year}-${month}-${safeDay}`)}
          />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  fill: {
    flex: 1,
    backgroundColor: colors.surface,
  },
  content: {
    paddingHorizontal: 20,
  },
  boldText: {
    fontWeight: '700',
  },

  // --- Compact Top Header ---
  topHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  titleBlock: {
    flex: 1,
    gap: 2,
  },
  headerTitle: {
    letterSpacing: -0.4,
  },
  stepPillBadge: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
    backgroundColor: colors.pale,
    borderWidth: 1,
    borderColor: colors.line,
  },

  // --- Live Membership Pass Card ---
  passCard: {
    borderRadius: 18,
    backgroundColor: colors.ink,
    padding: 14,
    marginBottom: 14,
    overflow: 'hidden',
    gap: 12,
    elevation: 4,
  },
  passTopAccent: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 3,
    backgroundColor: colors.gold,
  },
  passRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  passAvatarBox: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: colors.forest,
    alignItems: 'center',
    justifyContent: 'center',
  },
  passRightBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
  },
  passBottomStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.12)',
  },
  passCheckItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },

  // --- Staff Notice Banner ---
  commentBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: 14,
    backgroundColor: '#FFF6F4',
    borderWidth: 1,
    borderColor: '#FFDCD5',
    marginBottom: 12,
  },
  commentStripe: {
    width: 4,
    height: '100%',
    borderRadius: 2,
    backgroundColor: colors.gold,
  },

  // --- Stepper Tabs ---
  formContainer: {
    marginBottom: 12,
  },
  stepsBar: {
    flexDirection: 'row',
    gap: 6,
    padding: 4,
    borderRadius: 14,
    backgroundColor: colors.cream,
    borderWidth: 1,
    borderColor: colors.line,
    marginBottom: 12,
  },
  stepTab: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepTabActive: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.forest,
    elevation: 1,
  },
  stepTabDone: {
    backgroundColor: colors.pale,
  },
  stepTabText: {
    fontWeight: '600',
  },

  // --- Compact Form Card & 2-Column Rows ---
  stepCard: {
    padding: 16,
    borderRadius: 18,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
  },
  twoColRow: {
    flexDirection: 'row',
    gap: 10,
  },
  halfCol: {
    flex: 1,
  },

  // --- Custom DOB Field & Gender Pills ---
  customFieldLabel: {
    fontWeight: '600',
    marginBottom: 6,
    marginTop: 4,
  },
  dobPickerTrigger: {
    height: 48,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.cream,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  dobPickerTriggerFilled: {
    borderColor: colors.forest,
    backgroundColor: colors.surface,
  },
  calendarBadge: {
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 6,
    backgroundColor: colors.pale,
  },
  compactGroup: {
    marginBottom: 12,
  },
  genderRow: {
    flexDirection: 'row',
    gap: 6,
  },
  genderChip: {
    flex: 1,
    paddingVertical: 9,
    paddingHorizontal: 4,
    borderRadius: 10,
    backgroundColor: colors.cream,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  genderChipSelected: {
    backgroundColor: colors.pale,
    borderColor: colors.forest,
  },
  quickFillHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: -4,
    zIndex: 2,
  },
  naQuickChip: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    backgroundColor: colors.pale,
  },

  // --- Side-by-Side Document Upload Cards ---
  uploadIntro: {
    marginBottom: 12,
  },
  uploadSquareCard: {
    flex: 1,
    padding: 14,
    borderRadius: 16,
    backgroundColor: colors.cream,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    gap: 8,
  },
  uploadSquareCardDone: {
    backgroundColor: '#F5F9FF',
    borderColor: colors.forest,
  },
  uploadIconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  uploadIconCircleDone: {
    backgroundColor: colors.pale,
    borderColor: colors.forest,
  },
  miniStatusPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  miniStatusPending: {
    backgroundColor: colors.line,
  },
  miniStatusDone: {
    backgroundColor: colors.pale,
  },
  fullWidthBtn: {
    width: '100%',
    marginTop: 4,
  },
  confirmBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: 14,
    backgroundColor: colors.cream,
    borderWidth: 1,
    borderColor: colors.line,
    marginTop: 14,
  },
  confirmBoxChecked: {
    backgroundColor: colors.pale,
    borderColor: colors.forest,
  },

  // --- Non-Form Status Card ---
  statusNoticeCard: {
    padding: 16,
    borderRadius: 16,
    backgroundColor: colors.cream,
    borderWidth: 1,
    borderColor: colors.line,
    marginBottom: 14,
    gap: 8,
  },
  supportEmail: {
    fontWeight: '600',
  },

  // --- Error Alert ---
  errorBanner: {
    padding: 12,
    borderRadius: 12,
    backgroundColor: '#FFF1F3',
    borderWidth: 1,
    borderColor: '#FFD6DC',
    marginBottom: 12,
  },

  // --- Side-by-Side Bottom Action Buttons ---
  bottomActionsWrap: {
    gap: 10,
  },
  buttonRow: {
    flexDirection: 'row',
    gap: 10,
  },
  compactBtn: {
    paddingHorizontal: 6,
  },

  // --- Date of Birth Picker Modal ---
  modalBackdrop: {
    flex: 1,
    backgroundColor: colors.shade,
    justifyContent: 'flex-end',
  },
  dobSheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    padding: 20,
    gap: 16,
  },
  dobSheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  closeChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: colors.cream,
  },
  pickerColumnsRow: {
    flexDirection: 'row',
    gap: 8,
    height: 210,
  },
  pickerCol: {
    flex: 1,
    backgroundColor: colors.cream,
    borderRadius: 14,
    padding: 6,
    borderWidth: 1,
    borderColor: colors.line,
  },
  colHeader: {
    textAlign: 'center',
    paddingVertical: 4,
  },
  colScroll: {
    flex: 1,
  },
  pickerItem: {
    paddingVertical: 9,
    borderRadius: 8,
    alignItems: 'center',
    marginVertical: 2,
  },
  pickerItemActive: {
    backgroundColor: colors.forest,
  },

  // --- PDF Modal ---
  pdfModal: {
    flex: 1,
    backgroundColor: colors.surface,
  },
  pdfTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  pdf: {
    flex: 1,
  },
});