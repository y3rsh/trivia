# Implementation plan

| Milestone                 | Implemented slice                                                                                                 | Verification                                 |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------- | -------------------------------------------- |
| 1. Multiplayer foundation | Wrangler, SQLite rooms, host credentials, team registration, QR codes, persistent scoring and controller recovery | Workerd integration and browser lobby        |
| 2. Interactive gameplay   | Server-side question packs, buzzer, text and choices, host judging, timers and reveals                            | Engine, WebSocket and browser tests          |
| 3. Expanded modes         | Board grants, hidden solo bonus, whiteboards, closest answers, media and final wagers                             | Engine tests and browser board-to-wager flow |
| 4. Presentation           | Christmas and classic themes, role-specific layouts, sound, animated standings and reduced motion                 | Desktop, mobile and TV browser screenshots   |
| 5. Deployment and handoff | CI, manual deployment workflow, simulator and operating documentation                                             | Production build and Wrangler deploy dry run |

## Test scope

- **Engine** checks transitions, timers, buzzer ordering, pack validation, private projections, scoring, reversals, alternate answers and wagers.
- **Worker** uses actual Wrangler and SQLite through HTTP and WebSockets. It checks retries, privacy, role permissions, controller transfer, timer alarms, and restart recovery.
- **Browser** checks the complete rehearsal flow with independent Chromium contexts and laptop, phone and TV viewports. It also checks TV audio controls and runs automated accessibility scans on the landing page, host, TV, and buzzer views. Failures retain screenshots and a trace.
- **Party rehearsal** verifies the deployed domain, Wi-Fi, actual phones, TV casting, volume and fullscreen. These depend on the venue and devices.
