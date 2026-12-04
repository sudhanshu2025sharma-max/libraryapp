
# Task: Implement Native Library Discovery Search Using IIT Delhi Summon

You are working on the IIT Delhi Central Library mobile application. Implement a complete, production-ready **Library Discovery Search** feature using the existing IIT Delhi Summon discovery service.

## 1. Primary Objective

Integrate the IIT Delhi Summon discovery service into the existing React Native application.

The user must be able to:

- Search library resources using a native search interface.
- Receive search results directly inside the application.
- Access the feature without signing in (Guest Mode).
- See results from the consolidated Summon discovery index, which includes Koha catalogue records and other indexed electronic resources.
- Navigate through search results using pagination.

**STRICT REQUIREMENT:**

- Do NOT use WebView.
- Do NOT open the Summon website inside the application.
- Do NOT redirect users to the Summon search interface.
- Do NOT embed Summon HTML pages.
- Build the entire search and results experience using the application's existing native React Native components.
- Summon should function exclusively as the underlying discovery data provider.

## 2. Existing Summon Integration

The IIT Delhi Summon interface is:

[https://iitd.summon.serialssolutions.com/](https://iitd.summon.serialssolutions.com/)

The existing browser-based search interface makes the following request:

GET [https://iitd.summon.serialssolutions.com/api/search](https://iitd.summon.serialssolutions.com/api/search)

Example parameters:

- q=PYTHON
- pn=1
- ho=t
- include.ft.matches=f
- l=en
- screen_res=W1920H917
- \_\_refererURL=

The request currently returns JSON with HTTP 200 when accessed through the browser's existing Summon session.

The autocomplete endpoint observed in the browser is:

[https://api.summon.serialssolutions.com/autocomplete/suggest/search](https://api.summon.serialssolutions.com/autocomplete/suggest/search)

Do not confuse the autocomplete endpoint with the actual search endpoint.

### Important integration requirements

Before implementing the integration:

1. Inspect the existing Summon request and response structure.
2. Determine whether the `/api/search` endpoint can be accessed through an authorized server-side integration without replaying browser session cookies.
3. Do not hardcode browser session cookies, `rack.session`, `summon-sid`, or temporary SAML session credentials.
4. Do not attempt to bypass authentication, vendor restrictions, or rate limits.
5. Do not assume that the browser endpoint is a supported public API.
6. If server-side access requires an unsupported authentication mechanism, isolate the integration behind a provider service and document the exact blocker rather than introducing an unreliable workaround.

Keep the integration configurable so that the underlying provider can be changed to the official Summon Search API when IIT Delhi obtains the necessary credentials.

Never expose API credentials or private integration details in the React Native application.

## 3. Native Search Interface

Create a professional, minimal, academic-style discovery search interface consistent with the existing application design system.

Use the existing colours, typography, spacing, navigation, icons, and reusable components.

### Initial search screen

Include:

- Screen heading: Library Discovery
- Search input with search icon.
- Placeholder: "Search books, articles, journals and more..."
- Search button or native keyboard search action.
- Clear search control.
- Loading indicator.
- Recent searches, if the application already supports this pattern.

### Search behaviour

1. User enters a search query.
2. User submits the query.
3. The mobile application calls the Django backend.
4. The backend obtains the discovery results from Summon.
5. The backend normalizes the response.
6. The application displays native result cards.

Implement:

- Search input validation.
- Debouncing where appropriate.
- Request cancellation when a newer search replaces an older one.
- Prevention of duplicate requests.
- Loading and empty states.
- Pagination.
- Pull-to-refresh where appropriate.

Do not issue a Summon search request for every keystroke.

## 4. Search Results Interface

Display the actual fields available in the Summon response.

First inspect the response schema and map the available fields accurately. Do not invent metadata.

Where available, display:

- Resource title.
- Author.
- Publication year.
- Publisher.
- Resource type.
- Journal or source title.
- ISBN/ISSN.
- DOI.
- Abstract or description snippet.
- Full-text availability.
- Resource URL.
- Catalogue availability and holding information.

Use clean, readable native cards.

Differentiate between:

- Physical books.
- E-books.
- Journal articles.
- Journals.
- Conference papers.
- Other electronic resources.

Only display availability information when it is actually supplied by the relevant source. Do not assume that an indexed resource is physically available in the library.

Provide a suitable action to open the resource's original destination using the application's existing external-link handling.

## 5. Guest Access and Rate Limiting

The discovery search must be accessible to both authenticated and guest users.

### Guest users

Implement IP-based rate limiting on the Django backend.

**Limit: 30 catalogue search requests per minute per IP address.**

Requirements:

- Maximum 30 search requests within a rolling 60-second window per IP address.
- Enforce the limit on the backend, not merely in React Native.
- Apply the limit across all guest sessions originating from the same IP.
- Do not rely on device-side counters.
- Use the existing Redis infrastructure if configured.
- Use an atomic Redis-based rate-limiting implementation to avoid race conditions.
- If Redis is unavailable, use an appropriate existing backend mechanism and document its limitations.

### IP address identification

Implement IP extraction securely.

- Account for the application's reverse proxy configuration.
- Only trust forwarded IP headers from explicitly trusted proxies.
- Do not blindly trust user-supplied `X-Forwarded-For` headers.
- Ensure users cannot bypass limits simply by modifying HTTP headers.

### Rate-limit response

When a guest exceeds the limit, return HTTP 429.

Use this exact user-facing message:

"Too many requests. Please wait a moment or sign in for unlimited access."

The mobile application must display this message clearly and provide a way to sign in.

Do not silently retry a request that received HTTP 429.

### Authenticated users

Authenticated users should be exempt from the guest-specific 30-requests-per-minute limit.

Maintain appropriate backend protection against infrastructure abuse, but do not apply the guest-facing restriction to signed-in users.

## 6. Summon Failure and Six-Hour Cache Fallback

This is a critical requirement.

If the Summon service becomes unavailable, guest users must still be able to access previously cached discovery results.

Implement a cache with a six-hour refresh interval.

### Cache behaviour

- Cache successful search responses on the backend.
- Use a normalized search query and relevant search parameters as the cache key.
- Cache the normalized result data, including pagination metadata.
- Cache duration: 6 hours.
- Reuse cached results instead of repeatedly querying Summon when a valid cache entry exists.
- Refresh cache entries when they expire and a new successful provider response is obtained.

### Provider failure behaviour

If Summon is unavailable due to:

- Connection timeout.
- Connection failure.
- HTTP 5xx.
- Provider service outage.
- Other genuine upstream availability failures.

Then:

1. Check whether a previously cached response exists for the requested query and parameters.
2. If available, return the cached response.
3. Mark the response as stale.
4. Display a visible banner in the application:

"Showing cached catalogue results. Data may not be current."

5. Preserve the normal search-result layout.

If no cached result exists, display a professional error state explaining that discovery search is temporarily unavailable.

Do not display an empty result list as if the search succeeded.

Do not treat an invalid search query or ordinary zero-result response as a provider outage.

Do not use expired cached results as fresh data.

### Cache metadata

The backend should return metadata similar to:

- `cached`: Boolean.
- `stale`: Boolean.
- `cached_at`: Timestamp.
- `cache_expires_at`: Timestamp.
- `source`: Provider identifier.

The mobile application should use this information to display the appropriate freshness banner.

## 7. Backend API Design

Implement the integration using the existing Django backend architecture.

Create a dedicated discovery module/app if one does not already exist.

Suggested endpoint:

GET /api/discovery/search/?q=python&page=1

The endpoint must:

- Support guest requests.
- Support authenticated requests.
- Validate query parameters.
- Apply guest IP rate limiting.
- Retrieve data from the Summon provider.
- Normalize the response.
- Handle caching.
- Return consistent JSON.
- Handle upstream failures gracefully.

Suggested normalized response:

{\
"query": "python",\
"page": 1,\
"total": 0,\
"results": [],\
"pagination": {\
"current_page": 1,\
"total_pages": 0,\
"has_next": false,\
"has_previous": false\
},\
"meta": {\
"source": "summon",\
"cached": false,\
"stale": false,\
"cached_at": null,\
"cache_expires_at": null\
}\
}

This is a proposed application response format, not an assumption about Summon's actual response structure.

Map the real Summon JSON response into this format.

## 8. Advanced Search: Future Scope

Do not implement advanced search in this phase.

However, design the backend and frontend architecture so that advanced search can be added later without restructuring the entire feature.

Future capabilities may include:

- Title.
- Author.
- Subject.
- ISBN/ISSN.
- Publication year.
- Resource type.
- Full-text availability.
- Peer-reviewed articles.
- Physical and electronic resources.
- Faceted search.
- Sorting.

For now, implement only a basic keyword search with pagination.

## 9. Security and Performance

Implement the following:

- Keep provider integration details server-side.
- Never expose session cookies or secret credentials to the mobile application.
- Set sensible connection and response timeouts.
- Handle upstream errors.
- Prevent duplicate concurrent requests where appropriate.
- Normalize cache keys.
- Validate and sanitize query parameters.
- Avoid logging cookies, authentication headers, or sensitive session data.
- Log provider failures and response times without exposing credentials.
- Prevent cache poisoning.
- Ensure guest rate limits cannot be bypassed by changing request headers.
- Follow the existing project's authentication and permission architecture.

Do not introduce unnecessary dependencies or duplicate infrastructure already present in the project.

## 10. Implementation Workflow

Before changing code:

1. Inspect the complete existing project structure.
2. Identify the React Native navigation and screen architecture.
3. Identify the existing Django backend API structure.
4. Identify the authentication mechanism and how guest requests are handled.
5. Inspect existing Redis/cache configuration.
6. Identify the existing design system and reusable components.
7. Inspect the Summon integration evidence and available JSON response structure.

Then prepare a short implementation plan.

After that, implement the feature in the existing architecture.

Do not create a separate demonstration application or replace existing navigation.

Do not unnecessarily rewrite existing authentication or backend infrastructure.

## 11. Testing Requirements

Test the following scenarios:

1. Guest user performs a successful search.
2. Authenticated user performs a successful search.
3. Guest makes 30 requests within one minute.
4. Guest makes the 31st request within the same rolling minute.
5. The guest receives HTTP 429 with the exact specified message.
6. Authenticated user is exempt from the guest limit.
7. Repeated searches reuse valid cached responses.
8. Cached results expire after six hours.
9. Summon becomes unavailable and a cached response is returned.
10. The stale-data banner appears when fallback data is returned.
11. Summon becomes unavailable with no cached response.
12. A search returns zero results.
13. Pagination works correctly.
14. Multiple users behind the same IP share the guest limit.
15. Untrusted forwarded IP headers cannot bypass rate limiting.
16. No WebView is introduced.
17. No Summon session credentials are exposed in the APK.

## 12. Deliverables

After implementation, provide:

1. Files created and modified, with exact paths.
2. Backend architecture and provider integration explanation.
3. API endpoint documentation.
4. Rate-limiting implementation details.
5. Cache implementation and six-hour refresh behaviour.
6. React Native screen and component details.
7. Testing results.
8. Any remaining Summon API authentication or institutional access blockers.

**Most important:** Build a production-quality native discovery-search experience. Do not compromise existing application functionality, do not bypass Summon's access restrictions, and do not implement a WebView-based workaround.

Work within the existing codebase and preserve its established architecture and design language.

### **My additional recommendation**

There are two implementation details I particularly want Codex to get right:

1. **Cache search results per query**, rather than attempting to download and cache the entire Summon catalogue. Six hours should be the maximum freshness interval for each cached search response.
2. **Rate-limit before contacting Summon**, so guest requests that exceed the limit never reach the upstream service.
