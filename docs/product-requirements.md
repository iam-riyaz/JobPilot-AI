# Product requirements

An individual job seeker should be able to explain a match, prepare accurate materials and track an application from one job detail view. The first release assumes English text, one personal workspace per account and no employer access.

| Journey           | Required behavior                                                                                                                                                                                             |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Start             | Sign in, see data destinations, manage sessions and choose AI processing independently. Allow manual profile entry and tracking without AI.                                                                   |
| Verify experience | Upload text PDF or DOCX up to 5 MiB and 20 pages where measurable. Review extracted facts beside source excerpts. Edit, reject or confirm. Offer paste for scans or unreadable text.                          |
| Discover          | Save a pasted listing privately. Search authorized active catalog jobs and personal listings by text or meaning. Show source, freshness and filters. Recommend from confirmed profile with reasons and gaps.  |
| Decide            | Review requirements, correct extraction, inspect score arithmetic and jump to evidence. Show missing evidence separately from confirmed mismatches.                                                           |
| Prepare           | Compare tailored resume with original, accept individual edits, review and download approved text. Draft a letter and practice job-specific questions with a rubric. Ask follow-ups with clickable citations. |
| Track             | Save, apply, move through interviews, record outcomes and next action. Show counts and interview conversion for a selected submission cohort.                                                                 |
| Control           | View remaining allowance, reset date and operation history. Revoke AI consent, export records, remove documents or delete account.                                                                            |

Use a guided first-run checklist driven by actual data. Desktop uses list and detail panes. Mobile uses linked screens preserving filters and focus. Support 320px through desktop, WCAG 2.2 AA, visible focus, live status updates, text equivalents for charts and explicit stage menus alongside drag actions. Distinguish empty results, stale data, disabled AI, quota exhaustion and failed processing. Hide unreleased tools.

No autonomous applications, scraping, employer ranking, hiring predictions or inferred protected traits. A licensed feed is a launch dependency for broad discovery. Private listings alone support early testing. Use [phase gates](implementation-roadmap.md) for acceptance.
