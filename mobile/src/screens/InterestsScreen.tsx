import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AcademicTerm, api, LibraryUser } from '../api';
import { AppButton } from '../components/AppButton';
import { AppText } from '../components/AppText';
import { Icon } from '../components/Icon';
import { colors } from '../theme';

type Page = { results: AcademicTerm[]; count: number; refine_search?: boolean };
type Props = {
  user: LibraryUser;
  token: string;
  onDone: (user: LibraryUser) => void;
  onBack: () => void;
};
const label = (term: AcademicTerm) => term.display_label || term.label;
const stages = ['Subjects', 'Research', 'Review'];

function Highlight({ text, query }: { text: string; query: string }) {
  const words = query
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map(word => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (!words.length) return <AppText variant="bodyMedium">{text}</AppText>;
  const pattern = new RegExp(
    `(\\b(?:${words.join('|')})[\\p{L}\\p{N}-]*)`,
    'giu',
  );
  return (
    <AppText variant="bodyMedium" numberOfLines={2}>
      {text.split(pattern).map((part, index) => (
        <AppText
          key={index}
          variant="bodyMedium"
          style={index % 2 ? styles.highlight : undefined}
        >
          {part}
        </AppText>
      ))}
    </AppText>
  );
}

export function InterestsScreen({ user, token, onDone, onBack }: Props) {
  const safe = useSafeAreaInsets();
  const scroll = useRef<ScrollView>(null);
  const initial = user.personalization;
  const onboarding = !initial || initial.onboarding_status === 'pending';
  const [step, setStep] = useState(0);
  const [subjects, setSubjects] = useState<AcademicTerm[]>(
    initial?.subjects || [],
  );
  const [topics, setTopics] = useState<AcademicTerm[]>(initial?.topics || []);
  const [alerts, setAlerts] = useState(initial?.alerts_enabled || false);
  const [history, setHistory] = useState(initial?.history_enabled || false);
  const [query, setQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [activeSubject, setActiveSubject] = useState<string | null>(null);
  const [showAllSubjects, setShowAllSubjects] = useState(false);
  const [page, setPage] = useState<Page>({ results: [], count: 0 });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [saveError, setSaveError] = useState('');
  const [retry, setRetry] = useState(0);
  const [sheet, setSheet] = useState<'selected' | 'suggest' | null>(null);
  const [detail, setDetail] = useState<AcademicTerm | null>(null);
  const [suggestion, setSuggestion] = useState('');
  const [suggestionSent, setSuggestionSent] = useState(false);
  const parentKey =
    step === 1
      ? activeSubject ||
        subjects
          .map(t => t.id)
          .sort()
          .join(',')
      : '';

  useEffect(() => {
    if (step === 2) return;
    const controller = new AbortController();
    setLoading(true);
    setLoadError('');
    const timer = setTimeout(
      () => {
        const parents = parentKey
          .split(',')
          .filter(Boolean)
          .map(id => `&subject=${encodeURIComponent(id)}`)
          .join('');
        api<Page>(
          `/auth/interests/vocabulary/?kind=${
            step === 0 ? 'subject' : 'topic'
          }&q=${encodeURIComponent(query)}${parents}`,
          { signal: controller.signal },
          token,
        )
          .then(result => {
            if (!controller.signal.aborted) setPage(result);
          })
          .catch(e => {
            if (!controller.signal.aborted)
              setLoadError(
                e instanceof Error ? e.message : 'Unable to load interests.',
              );
          })
          .finally(() => {
            if (!controller.signal.aborted) setLoading(false);
          });
      },
      query.trim() ? 250 : 0,
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [step, query, parentKey, token, retry]);

  function changeStep(next: number) {
    Keyboard.dismiss();
    setSearchFocused(false);
    setStep(next);
    setQuery('');
    setPage({ results: [], count: 0 });
    setLoadError('');
    setSaveError('');
    setLoading(next !== 2);
    scroll.current?.scrollTo({ y: 0, animated: false });
  }
  function remove(term: AcademicTerm) {
    if (term.kind === 'subject') {
      setSubjects(current => current.filter(t => t.id !== term.id));
      setTopics(current => current.filter(t => t.subject_id !== term.id));
      if (activeSubject === term.id) setActiveSubject(null);
    } else setTopics(current => current.filter(t => t.id !== term.id));
  }
  function toggle(term: AcademicTerm) {
    const selected = term.kind === 'subject' ? subjects : topics;
    if (selected.some(t => t.id === term.id)) remove(term);
    else if (term.kind === 'subject' && subjects.length < 5)
      setSubjects([...subjects, term]);
    else if (term.kind !== 'subject' && topics.length < 15)
      setTopics([...topics, term]);
  }
  async function save(skip = false) {
    setBusy(true);
    setSaveError('');
    try {
      const result = await api<{ user: LibraryUser }>(
        '/auth/interests/',
        {
          method: 'PUT',
          body: JSON.stringify({
            subject_ids: skip ? [] : subjects.map(t => t.id),
            topic_ids: skip ? [] : topics.map(t => t.id),
            alerts_enabled: skip ? false : alerts,
            history_enabled: skip ? false : history,
            onboarding_status: skip ? 'skipped' : 'completed',
          }),
        },
        token,
      );
      onDone(result.user);
    } catch (e) {
      setSaveError(
        e instanceof Error ? e.message : 'Unable to save your interests.',
      );
    } finally {
      setBusy(false);
    }
  }
  async function suggest() {
    setBusy(true);
    setSaveError('');
    try {
      await api(
        '/auth/interests/suggest/',
        { method: 'POST', body: JSON.stringify({ label: suggestion }) },
        token,
      );
      setSuggestionSent(true);
      setSuggestion('');
    } catch (e) {
      setSaveError(
        e instanceof Error ? e.message : 'Unable to send suggestion.',
      );
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    const listener = BackHandler.addEventListener('hardwareBackPress', () => {
      if (busy) return true;
      if (sheet || detail) {
        setSheet(null);
        setDetail(null);
      } else if (step) changeStep(step - 1);
      else onBack();
      return true;
    });
    return () => listener.remove();
  }, [busy, sheet, detail, step, onBack]);
  const selected = step === 0 ? subjects : topics;
  const visible =
    step === 0 && !query.trim() && !showAllSubjects
      ? page.results.slice(0, 8)
      : page.results;
  const allSelected = [...subjects, ...topics];
  function reviewSection(title: string, items: AcademicTerm[], target: number) {
    return (
      <View style={styles.reviewCard}>
        <View style={styles.row}>
          <AppText variant="cardTitle">{title}</AppText>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={`Edit ${title.toLowerCase()}`}
            style={styles.smallAction}
            onPress={() => changeStep(target)}
          >
            <AppText color="forest" variant="bodyMedium">
              Edit
            </AppText>
          </TouchableOpacity>
        </View>
        {items.length ? (
          <View style={styles.chips}>
            {items.map(term => (
              <View style={styles.summaryChip} key={term.id}>
                <AppText variant="caption" color="forest">
                  {label(term)}
                </AppText>
              </View>
            ))}
          </View>
        ) : (
          <AppText color="muted">
            No specific interests selected. You can add them later.
          </AppText>
        )}
      </View>
    );
  }
  return (
    <KeyboardAvoidingView
      style={styles.fill}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View style={[styles.top, { paddingTop: safe.top + 4 }]}>
        <View style={styles.row}>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={step ? 'Previous step' : 'Close interest setup'}
            onPress={() => (step ? changeStep(step - 1) : onBack())}
            disabled={busy}
            style={styles.iconButton}
          >
            <Icon name={step ? 'arrowLeft' : 'close'} size={20} />
          </TouchableOpacity>
          <AppText variant="bodyMedium">Your interests</AppText>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={onboarding ? 'Skip for now' : 'Cancel changes'}
            disabled={busy}
            onPress={() => (onboarding ? save(true) : onBack())}
            style={styles.textButton}
          >
            <AppText color="muted">{onboarding ? 'Later' : 'Cancel'}</AppText>
          </TouchableOpacity>
        </View>
      </View>
      <ScrollView
        ref={scroll}
        style={styles.flex}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
      >
        <View>
          {!searchFocused && (
            <>
              <View style={styles.progress}>
                {stages.map((stage, index) => (
                  <View key={stage} style={styles.progressPart}>
                    <View
                      style={[
                        styles.progressLine,
                        index <= step && styles.progressActive,
                      ]}
                    />
                    <AppText
                      variant="caption"
                      color={index === step ? 'forest' : 'muted'}
                    >
                      {stage}
                    </AppText>
                  </View>
                ))}
              </View>
              <AppText
                variant="title"
                accessibilityRole="header"
                style={styles.title}
              >
                {
                  [
                    'What do you study?',
                    'What interests you?',
                    'Review your interests',
                  ][step]
                }
              </AppText>
              <AppText color="muted" style={styles.intro}>
                {
                  [
                    'Choose 1–5 subjects.',
                    'Optional. Start with a research area, or search for a specific topic.',
                    'Your choices stay editable in Profile.',
                  ][step]
                }
              </AppText>
            </>
          )}
          {step < 2 && (
            <View style={styles.search}>
              <Icon name="search" size={19} color={colors.muted} />
              <TextInput
                accessibilityLabel={
                  step === 0 ? 'Search subjects' : 'Search research interests'
                }
                value={query}
                placeholder={
                  step === 0
                    ? 'Find a subject'
                    : 'Search a topic, e.g. machine learning'
                }
                placeholderTextColor={colors.faint}
                onFocus={() => setSearchFocused(true)}
                onBlur={() => setSearchFocused(false)}
                autoCorrect={false}
                autoCapitalize="none"
                onChangeText={value => {
                  setQuery(value);
                  setPage({ results: [], count: 0 });
                  setLoading(true);
                }}
                style={styles.searchInput}
              />
              {!!query && (
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel="Clear search"
                  onPress={() => {
                    setQuery('');
                    setLoading(true);
                  }}
                  style={styles.clear}
                >
                  <Icon name="close" size={16} />
                </TouchableOpacity>
              )}
            </View>
          )}
          {step === 1 && subjects.length > 1 && (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.filters}
            >
              {[
                {
                  id: '',
                  display_label: 'All subjects',
                  label: 'All subjects',
                },
                ...subjects,
              ].map(term => (
                <TouchableOpacity
                  key={term.id}
                  accessibilityRole="tab"
                  accessibilityState={{
                    selected: (activeSubject || '') === term.id,
                  }}
                  onPress={() => {
                    setActiveSubject(term.id || null);
                    setLoading(true);
                  }}
                  style={[
                    styles.filter,
                    (activeSubject || '') === term.id && styles.activeFilter,
                  ]}
                >
                  <AppText
                    variant="caption"
                    color={
                      (activeSubject || '') === term.id ? 'surface' : 'muted'
                    }
                  >
                    {label(term as AcademicTerm)}
                  </AppText>
                </TouchableOpacity>
              ))}
            </ScrollView>
          )}
        </View>

        {step < 2 && (
          <>
            <View style={styles.sectionHeading}>
              <AppText variant="bodyMedium">
                {query.trim()
                  ? 'Best matches'
                  : step === 0
                  ? 'Subjects to explore'
                  : 'Research areas to explore'}
              </AppText>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="View selected interests"
                style={styles.smallAction}
                onPress={() => setSheet('selected')}
              >
                <AppText color="forest" variant="caption">
                  {selected.length} selected
                </AppText>
              </TouchableOpacity>
            </View>
            {loading ? (
              <View style={styles.empty}>
                <ActivityIndicator color={colors.forest} />
                <AppText color="muted" style={styles.loadingLabel}>
                  Finding your interests…
                </AppText>
              </View>
            ) : loadError ? (
              <View style={styles.empty}>
                <AppText color="danger" accessibilityRole="alert">
                  {loadError}
                </AppText>
                <AppButton
                  label="Try again"
                  outline
                  onPress={() => setRetry(retry + 1)}
                />
              </View>
            ) : (
              <>
                {!visible.length && (
                  <View style={styles.empty}>
                    <Icon name="search" size={28} color={colors.muted} />
                    <AppText variant="cardTitle">No close matches</AppText>
                    <AppText color="muted" style={styles.center}>
                      Try a shorter phrase or a broader research area. Your
                      subjects are enough to get started.
                    </AppText>
                  </View>
                )}
                <View style={step === 0 && !query ? styles.grid : undefined}>
                  {visible.map(term => {
                    const checked = selected.some(t => t.id === term.id);
                    const disabled =
                      !checked && selected.length >= (step === 0 ? 5 : 15);
                    return (
                      <View
                        key={term.id}
                        style={[
                          step === 0 && !query ? styles.tile : styles.result,
                          checked && styles.checked,
                          disabled && styles.disabled,
                        ]}
                      >
                        <TouchableOpacity
                          accessibilityRole="checkbox"
                          accessibilityLabel={label(term)}
                          accessibilityState={{ checked, disabled }}
                          disabled={disabled || busy}
                          onPress={() => toggle(term)}
                          style={styles.option}
                        >
                          <View
                            style={[
                              styles.checkbox,
                              checked && styles.checkboxChecked,
                            ]}
                          >
                            {checked && (
                              <Icon name="check" size={13} color="white" />
                            )}
                          </View>
                          <View style={styles.flex}>
                            <Highlight text={label(term)} query={query} />
                            {term.suggested && step === 0 && !query && (
                              <AppText
                                color="forest"
                                variant="caption"
                                style={styles.smallGap}
                              >
                                For your department
                              </AppText>
                            )}
                            {term.resource_count !== undefined && (
                              <AppText
                                variant="caption"
                                color="muted"
                                style={styles.smallGap}
                              >
                                {term.resource_count === null
                                  ? 'Checking collection coverage'
                                  : term.resource_count === 0
                                  ? 'No mapped resources yet'
                                  : `${term.resource_count.toLocaleString()} library resources`}
                              </AppText>
                            )}
                            {term.match && (
                              <View style={styles.matchLine}>
                                <View style={styles.matchBadge}>
                                  <AppText color="forest" variant="tiny">
                                    {term.match.label}
                                  </AppText>
                                </View>
                                {term.match.source === 'keyword' && (
                                  <AppText
                                    variant="caption"
                                    color="muted"
                                    numberOfLines={1}
                                    style={styles.flex}
                                  >
                                    {term.match.term}
                                  </AppText>
                                )}
                              </View>
                            )}
                            {step === 1 && !query && (
                              <AppText
                                variant="caption"
                                color="muted"
                                style={styles.smallGap}
                              >
                                {subjects.find(s => s.id === term.subject_id)
                                  ? label(
                                      subjects.find(
                                        s => s.id === term.subject_id,
                                      )!,
                                    )
                                  : 'Research area'}
                              </AppText>
                            )}
                          </View>
                        </TouchableOpacity>
                        {step === 1 && term.kind === 'topic' && (
                          <TouchableOpacity
                            accessibilityRole="button"
                            accessibilityLabel={`About ${label(term)}`}
                            onPress={() => setDetail(term)}
                            style={styles.info}
                          >
                            <AppText color="muted" variant="caption">
                              About
                            </AppText>
                          </TouchableOpacity>
                        )}
                      </View>
                    );
                  })}
                </View>
                {step === 0 && !query && page.results.length > 8 && (
                  <TouchableOpacity
                    accessibilityRole="button"
                    onPress={() => setShowAllSubjects(!showAllSubjects)}
                    style={styles.browse}
                  >
                    <AppText color="forest" variant="bodyMedium">
                      {showAllSubjects
                        ? 'Show fewer subjects'
                        : `Browse all ${page.results.length} subjects`}
                    </AppText>
                    <Icon name="chevron" size={16} color={colors.forest} />
                  </TouchableOpacity>
                )}
                {step === 1 && !query && visible.length > 0 && (
                  <AppText color="muted" variant="caption" style={styles.hint}>
                    Looking for something more specific? Use the search above.
                  </AppText>
                )}
                {query.trim() && page.refine_search && (
                  <AppText color="muted" variant="caption" style={styles.hint}>
                    Showing the 8 closest matches. Add another word to narrow
                    your search.
                  </AppText>
                )}
              </>
            )}
            {!onboarding && step === 1 && (
              <TouchableOpacity
                accessibilityRole="button"
                onPress={() => {
                  setSaveError('');
                  setSheet('suggest');
                }}
                style={styles.browse}
              >
                <AppText color="muted" variant="caption">
                  Can’t find your topic? Suggest one
                </AppText>
              </TouchableOpacity>
            )}
          </>
        )}
        {step === 2 && (
          <>
            {reviewSection('Subjects', subjects, 0)}
            {reviewSection('Research interests', topics, 1)}
            <AppText variant="cardTitle" style={styles.preferenceTitle}>
              Personalization preferences
            </AppText>
            <View style={styles.reviewCard}>
              <View style={styles.preference}>
                <View style={styles.flex}>
                  <AppText variant="bodyMedium">New-resource alerts</AppText>
                  <AppText
                    color="muted"
                    variant="caption"
                    style={styles.smallGap}
                  >
                    Get instant in-app alerts when matching library resources
                    are added.
                  </AppText>
                </View>
                <Switch
                  accessibilityLabel="SDI alerts"
                  value={alerts}
                  onValueChange={setAlerts}
                  trackColor={{ true: colors.forest }}
                />
              </View>
              <View style={styles.divider} />
              <View style={styles.preference}>
                <View style={styles.flex}>
                  <AppText variant="bodyMedium">Use borrowing history</AppText>
                  <AppText
                    color="muted"
                    variant="caption"
                    style={styles.smallGap}
                  >
                    Allow past loans to improve personalization. This is
                    optional.
                  </AppText>
                </View>
                <Switch
                  accessibilityLabel="Use borrowing history"
                  value={history}
                  onValueChange={setHistory}
                  trackColor={{ true: colors.forest }}
                />
              </View>
            </View>
          </>
        )}
      </ScrollView>
      <View
        style={[styles.footer, { paddingBottom: Math.max(safe.bottom, 12) }]}
      >
        {!!saveError && !sheet && (
          <AppText
            color="danger"
            accessibilityRole="alert"
            style={styles.footerError}
          >
            {saveError}
          </AppText>
        )}
        <View style={styles.row}>
          <AppText variant="caption" color="muted">
            {step === 0
              ? `${subjects.length} of 5 subjects`
              : step === 1
              ? `${topics.length} of 15 interests · optional`
              : `${subjects.length} subjects · ${topics.length} interests`}
          </AppText>
          {step === 1 && topics.length === 0 && (
            <TouchableOpacity
              accessibilityRole="button"
              onPress={() => changeStep(2)}
            >
              <AppText color="forest" variant="caption">
                Skip this step
              </AppText>
            </TouchableOpacity>
          )}
        </View>
        <AppButton
          label={
            step === 2
              ? 'Save interests'
              : step === 1
              ? 'Review choices'
              : 'Continue'
          }
          disabled={subjects.length === 0}
          busy={busy}
          onPress={() => (step === 2 ? save() : changeStep(step + 1))}
        />
      </View>
      <Modal
        visible={!!sheet || !!detail}
        transparent
        animationType="slide"
        onRequestClose={() => {
          setSheet(null);
          setDetail(null);
        }}
      >
        <View style={styles.scrim}>
          <View
            style={[styles.sheet, { paddingBottom: Math.max(safe.bottom, 20) }]}
          >
            <View style={styles.row}>
              <AppText variant="cardTitle">
                {detail
                  ? 'About this topic'
                  : sheet === 'suggest'
                  ? 'Suggest a topic'
                  : 'Your selections'}
              </AppText>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Close details"
                disabled={busy}
                onPress={() => {
                  setSheet(null);
                  setDetail(null);
                }}
                style={styles.iconButton}
              >
                <Icon name="close" size={20} />
              </TouchableOpacity>
            </View>
            <ScrollView
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.sheetContent}
            >
              {detail ? (
                <>
                  <AppText variant="section">{label(detail)}</AppText>
                  <AppText color="muted">
                    {detail.description ||
                      'A specific research topic within your selected subjects.'}
                  </AppText>
                </>
              ) : sheet === 'suggest' ? (
                <>
                  <AppText color="muted">
                    A librarian will review your suggestion. It won’t change
                    your selected interests.
                  </AppText>
                  <TextInput
                    accessibilityLabel="Topic suggestion"
                    placeholder="Topic name"
                    placeholderTextColor={colors.faint}
                    value={suggestion}
                    maxLength={200}
                    onChangeText={value => {
                      setSuggestion(value);
                      setSuggestionSent(false);
                    }}
                    style={styles.suggestionInput}
                  />
                  <AppButton
                    label="Send suggestion"
                    outline
                    busy={busy}
                    disabled={!suggestion.trim()}
                    onPress={suggest}
                  />
                  {suggestionSent && (
                    <AppText color="forest">
                      Suggestion sent for review.
                    </AppText>
                  )}
                  {!!saveError && (
                    <AppText color="danger" accessibilityRole="alert">
                      {saveError}
                    </AppText>
                  )}
                </>
              ) : (
                <>
                  {!allSelected.length && (
                    <AppText color="muted">
                      Your choices will appear here.
                    </AppText>
                  )}
                  {allSelected.map(term => (
                    <View style={styles.selectionRow} key={term.id}>
                      <View style={styles.flex}>
                        <AppText variant="bodyMedium">{label(term)}</AppText>
                        <AppText color="muted" variant="caption">
                          {term.kind === 'subject'
                            ? 'Subject'
                            : 'Research interest'}
                        </AppText>
                      </View>
                      <TouchableOpacity
                        accessibilityRole="button"
                        accessibilityLabel={`Remove ${label(term)}`}
                        onPress={() => remove(term)}
                        style={styles.iconButton}
                      >
                        <Icon name="close" size={18} />
                      </TouchableOpacity>
                    </View>
                  ))}
                </>
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
}
const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.cream },
  flex: { flex: 1 },
  top: {
    paddingHorizontal: 24,
    paddingBottom: 4,
    backgroundColor: colors.surface,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  iconButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  smallAction: {
    minHeight: 44,
    minWidth: 44,
    justifyContent: 'center',
    alignItems: 'flex-end',
  },
  textButton: {
    paddingVertical: 10,
    minWidth: 44,
    minHeight: 44,
    alignItems: 'flex-end',
  },
  progress: { flexDirection: 'row', gap: 8, marginTop: 2, marginBottom: 10 },
  progressPart: { flex: 1, gap: 7 },
  progressLine: { height: 3, backgroundColor: colors.line, borderRadius: 2 },
  progressActive: { backgroundColor: colors.forest },
  title: { fontSize: 23, lineHeight: 29 },
  intro: { marginTop: 4, marginBottom: 10 },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 14,
    paddingLeft: 14,
    backgroundColor: colors.cream,
  },
  searchInput: {
    flex: 1,
    minHeight: 50,
    color: colors.ink,
    fontSize: 14,
    paddingVertical: 12,
  },
  clear: {
    padding: 12,
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filters: { gap: 8, paddingTop: 14 },
  filter: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 20,
    backgroundColor: colors.cream,
  },
  activeFilter: { backgroundColor: colors.forest },
  content: { paddingHorizontal: 24, paddingTop: 10, paddingBottom: 16 },
  sectionHeading: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  tile: {
    width: '48%',
    minHeight: 62,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 16,
    backgroundColor: colors.surface,
  },
  result: {
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 16,
    backgroundColor: colors.surface,
    marginBottom: 10,
  },
  option: {
    flexDirection: 'row',
    gap: 10,
    padding: 10,
    flex: 1,
    alignItems: 'flex-start',
  },
  checked: { backgroundColor: colors.pale, borderColor: colors.forest },
  disabled: { opacity: 0.45 },
  checkbox: {
    width: 20,
    height: 20,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  checkboxChecked: {
    backgroundColor: colors.forest,
    borderColor: colors.forest,
  },
  smallGap: { marginTop: 5 },
  highlight: { color: colors.forest, backgroundColor: colors.paleStrong },
  matchLine: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
    marginTop: 8,
  },
  matchBadge: {
    backgroundColor: colors.pale,
    borderRadius: 5,
    paddingHorizontal: 7,
    paddingVertical: 4,
  },
  info: {
    minHeight: 44,
    justifyContent: 'center',
    alignSelf: 'flex-end',
    paddingHorizontal: 15,
    paddingBottom: 12,
  },
  browse: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 18,
  },
  hint: { marginTop: 8, lineHeight: 19 },
  empty: { paddingVertical: 30, alignItems: 'center', gap: 14 },
  center: { textAlign: 'center' },
  loadingLabel: { marginTop: 4 },
  footer: {
    borderTopWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 24,
    paddingTop: 14,
    gap: 12,
    backgroundColor: colors.surface,
  },
  footerError: { marginBottom: 2 },
  reviewCard: {
    padding: 18,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 18,
    backgroundColor: colors.surface,
    marginBottom: 14,
    gap: 14,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  summaryChip: {
    backgroundColor: colors.pale,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  preferenceTitle: { marginTop: 12, marginBottom: 14 },
  preference: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  divider: { height: 1, backgroundColor: colors.line },
  scrim: { flex: 1, justifyContent: 'flex-end', backgroundColor: colors.shade },
  sheet: {
    backgroundColor: colors.surface,
    maxHeight: '75%',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 24,
    paddingTop: 16,
  },
  sheetContent: { gap: 16, paddingVertical: 20 },
  selectionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderBottomWidth: 1,
    borderColor: colors.line,
    paddingBottom: 12,
  },
  suggestionInput: {
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 12,
    padding: 14,
    color: colors.ink,
  },
});
