# JobPilot AI UI foundation

The public site and the interactive demo use a shared brand, typography and controls. The public landing illustration uses a folded paper plane and flight paths. The workspace prioritizes records, decisions and evidence. Its dark palette uses lighter text and a separate accent token for text links.

## Design tokens

| Role           | Light   | Dark    |
| -------------- | ------- | ------- |
| Canvas         | #f7f8fb | #101217 |
| Surface        | #ffffff | #191c23 |
| Text           | #171c29 | #f4f6fd |
| Secondary text | #606b7d | #adb6c8 |
| Text link      | #1956e8 | #8aafff |
| Primary button | #205cfa | #205cfa |
| Divider        | #e2e6ed | #313641 |

Use locally bundled Inter Variable. The workspace scale uses 12px captions, 13px controls, 14px body, 16px section labels and 28px page titles. Mobile titles step down to 25px. The landing headline is the only display type. Layout uses a 4px spacing unit, 20px gaps, 24px surface padding and 12px panel corners. Use the token definitions in apps/web/src/style.css for exact values.

## Components and behavior

- packages/ui owns Button, Field, Empty, ErrorState and Skeleton. The web shared layer composes these with Radix Dialog using the shadcn/ui composition pattern. It also owns the brand, navigation drawer, page header, search, filters, theme switch and live notifications.
- The demo layer owns the responsive records table, stage editor, date selector, miniature trends, activity chart, company marks and local file picker. Data-specific charts expose counts and dates to assistive technology. Stage names remain visible without relying on color.
- Navigation collapses to a rail on request and uses a modal drawer at 950px and below. At 760px, the workspace stacks panels, reflows metrics into two columns and removes secondary table details. The landing preview switches to a mobile capture at 620px.
- Tab to the skip link or use Ctrl+K / Cmd+K in the demo. Type a page name, use arrow keys and Enter, or press Escape to dismiss. Dialogs use focus containment and restore focus on dismissal. Reduced motion suppresses transitions.
- TanStack Query owns the live service check at /status. Zustand stores appearance, rail state and notifications. Only the appearance preference persists locally. React state holds isolated demo changes. Navigation, API health and demo data have distinct ownership.

## Routes and integration limits

Public routes include /, /features, /how-it-works, /login, /register, /privacy, /terms and /status. Account entry screens route users to the demo and never request credentials. Legal copy describes the preview only and needs review before launch.

The sample workspace lives under /demo. Child paths are resume, analysis, jobs, details, match, tailoring, copilot, interview, tracker, analytics and settings. This is a preview of the authenticated layout. No production route uses demo records as fallback data. The dashboard preview images on the landing page are linked, labeled captures of this demo. Regenerate them from /demo in light and dark at 1280×800 and 400×740 with 2x device scale after dashboard changes.

The preview uses fixed May 2026 records. Skill coverage is an illustrative calculation. Coaching prompts are scripted. The file control checks file name and size locally. No production matching, document processing, account creation, submission or AI call is included. Do not enter personal information.

## Design review

1. Build with pnpm build. Run pnpm --filter @jobpilot/web exec vite preview --port 4280 and optionally start the API and dependencies for a healthy status response.
2. In a second terminal run pnpm test:design. Override UI_ORIGIN for another preview. The suite needs Chromium. See README.md for installation.
3. Inspect work/review for full-page screenshots and the console for Axe WCAG A/AA findings, page errors and horizontal overflow. The suite covers 20 routes at 1440×960, 820×1100, 390×844 and dark desktop at 1280×900. It also exercises keyboard navigation, application editing and the 320px drawer.
4. Supplement automation with manual keyboard, zoom, screen-reader, touch and cross-browser testing before release. A clean automated run cannot establish conformance.

Production routing requires SPA fallback to index.html for UI paths. Keep /api outside the fallback and avoid caching HTML across releases.
