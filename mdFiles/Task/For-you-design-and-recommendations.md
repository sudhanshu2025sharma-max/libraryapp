# For You: visual design and recommendation reasoning

Updated 2026-12-02.

## Reading experience

For You now uses a reading-shelf layout: a pinned navigation bar, clear For You/Saved tabs, format filters, a distinct lead recommendation, and compact cover-led rows. Home shows a lead recommendation and one additional resource instead of three text panels. Existing local cover endpoints provide images; readable title/author cover placeholders remain available while images load or fail. The full feed uses a virtualized list so off-screen covers are not all mounted immediately.

Each card has Save, feedback, and Why this controls. Why this shows the selected matching interest, the mapping method, and the stored public catalogue evidence. Broader-subject suggestions are labelled. Saved items explain that the user saved them; they do not claim a personalized metadata match. Feedback preserves the original explanation after Save or preference changes.

Loading placeholders, refresh errors that preserve the existing shelf, empty format states, saved pagination, and Undo remain supported. Re-tapping the current shelf no longer clears loaded resources; refreshing a paged saved shelf restarts at the first page. Resource detail hardware Back returns to the shelf for e-books and curated arrivals.

## Why use a shared vocabulary?

User interests and library records often use different wording. OpenAlex IDs provide a common reference. For example, Machine learning is an alias for the Artificial Intelligence research area. A book with that catalogue subject can be linked to the same area the reader selected, even though the displayed labels differ.

The app stores the original catalogue metadata and the evidence behind each link. It does not read or understand the full book. It does not currently use borrowing history, peer-reader behaviour, or click history to rank the feed. Department data reorders onboarding suggestions rather than restricting the recommendation feed.

## Document-to-interest mapping

The mapper normalizes punctuation and case and looks for word-bounded phrases in subject headings, titles, and descriptions. Labels, staff aliases, and conservative unique topic keywords can create links. Generic single words and short acronyms do not scan arbitrary prose. Detailed topic links roll up to their research area and broader subject.

| Evidence | Rule weight |
| --- | ---: |
| Exact subject heading | 100 |
| Label/alias phrase in subject heading | 95 |
| Label/alias phrase in title | 90 |
| Eligible unique-keyword phrase in subject heading | 75 |
| Eligible unique-keyword phrase in title | 70 |
| Phrase in description/abstract | 60 |

Research-area rollups subtract 2; broader-subject rollups subtract 5 from the originating weight. These weights express rule priority, not measured confidence or probability of relevance. Weak-keyword and description-only links cannot trigger SDI alerts.

## Ranking for one reader

The engine retrieves up to 40 pre-ranked candidates for each selected term, verifies current source visibility, and computes:

`priority = interest priority + mapping weight + bounded feedback adjustment`

Interest priorities are 100 for a selected research area/topic, 40 for a selected broad subject, and 20 for broader-subject fallback when narrower interests were also selected. The strongest matching link represents a work; matching many aliases does not repeatedly add points.

Save or More like this contributes +8 per matching feedback signal. Not relevant contributes -6 to related selected-term signals. The combined adjustment is bounded between -12 and +16. Hide and Not relevant remove the same work across duplicate copies. Reset and Unsave have separate meanings.

ISBN/work identity removes duplicates. Subject balancing prevents one discipline filling the first screen. Recency is a tie-break based on first observation in the app, not publication year. The feed returns a bounded selection of 12 resources, while saved resources support paging. A reader with no selected interests sees collection exploration with an invitation to choose interests.

## Concrete example from device review

The lead book Artificial intelligence in heat transfer: advances in numerical heat transfer was connected to Artificial Intelligence through its Machine learning catalogue heading. The Why this sheet displayed that heading and its mapping method. This explains the recommendation directly; the app is not claiming to have inferred an interest in heat transfer from reading behaviour.

Broad interests such as Artificial Intelligence can therefore produce books across application domains. More specific selected interests, feedback, and accurate catalogue metadata improve the selection. A mapping can still be inaccurate when metadata is incorrect or terminology is ambiguous. The mapping audit and staff label/alias tools support review; no empirical accuracy percentage is claimed.

## Verification

The updated full shelf and real cover presentation were inspected on the connected phone, and the actual Why this sheet was opened and checked. The development FPS overlay was hidden for the visual review. No saved reading preferences were changed during device inspection. Automated checks cover mapping evidence/cover serialization, saved explanations, explanation preservation after feedback, format filtering, active-tab stability, Save, Undo, and inbox behaviour.

Final verification: 20 backend SDI tests and 23 mobile tests passed. TypeScript, targeted lint, Django system checks, migration consistency, and the offline Android debug build passed. The isolated PostgreSQL test server was stopped. The API serves matching evidence and cover paths, and the updated full shelf, Home cards, real covers, and a real Why this sheet were inspected on the connected phone.
