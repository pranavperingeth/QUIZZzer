# QUIZZzer

**A real-time multiplayer quiz platform built with FastAPI WebSockets, React, PostgreSQL, and Redis.**

QUIZZzer enables hosts to create interactive quizzes and run live, synchronized multiplayer game rooms identified by unique room codes. Questions broadcast simultaneously to every connected participant with server-synchronized countdown timers, authoritative answer validation, time-weighted scoring, resilient reconnection handling, and live updating leaderboards.

---

## Overview

In a live multiplayer quiz, client clocks drift, network latency varies, and duplicate submissions or sudden disconnects can easily break game state. QUIZZzer solves these challenges with a server-authoritative architecture:

- **Low-Latency Real-Time Rooms:** Native FastAPI WebSockets broadcast state transitions, questions, and live standings across concurrent rooms.
- **Synchronized Timers:** The backend emits UTC `server_now` and `ends_at` timestamps so every client computes its own clock offset and renders an aligned countdown.
- **Authoritative Validation & Scoring:** Answers are verified on the server, deduplicated per player and question, and scored using correctness plus response speed.
- **Resilient Connections:** Reconnect tokens allow players who drop off to rejoin mid-game without losing their identity or accumulated score.
- **Built to Scale:** Ephemeral room state is designed behind a store abstraction so Redis Hashes, Sorted Sets, and Pub/Sub enable horizontal scaling across multiple backend workers.

---

## Key Features

### Core Features (MVP)
- **Concurrent Quiz Rooms:** Create and join isolated game sessions via unique room codes.
- **Real-Time WebSocket Backend:** Bidirectional event-driven communication across hosts and all connected players.
- **Host Dashboard:** Create and manage quizzes, author MCQ questions, configure per-question timers, and control game lifecycle (start, advance, end).
- **Simultaneous Question Delivery & Timer Sync:** Synchronized question broadcasts with aligned client countdowns.
- **Server-Authoritative Validation:** Strict server-side answer verification and one-submission-per-question enforcement.
- **Time-Weighted Scoring:** Score calculation combining answer correctness with remaining response time.
- **Live Leaderboard:** Real-time standings updated automatically as submissions arrive and rounds conclude.
- **Graceful Disconnection & Reconnection:** Session tokens and state snapshots let disconnected players rejoin seamlessly without interrupting active gameplay.

### Advanced Capabilities (Phase 2 Roadmap)
- **Spectator Mode:** Read-only live viewing for non-competing participants.
- **Public & Private Rooms:** Discoverable public lobbies and password-protected private rooms.
- **Rich Question Formats:** Support for multiple-select, true/false, and image-based questions.
- **Analytics & History:** Persistent quiz history, participant statistics, and question-level performance metrics.
- **Live Visual Indicators:** Real-time animations and indicators showing which players have locked in answers.
- **Advanced Host Controls:** Pause, resume, skip active questions, and remove disruptive participants mid-session.
- **Redis Session Management & Pub/Sub:** Horizontal scaling across multiple FastAPI backend instances with Redis Sorted Sets and Pub/Sub fan-out.
- **One-Command Container Setup:** Production-ready `Dockerfile` and `docker-compose.yml` orchestration.

---

## System Architecture

```mermaid
flowchart LR
    H["Host Browser (React)"] -->|"REST and WS"| N["Nginx Reverse Proxy"]
    P["Player Browsers (React)"] -->|"REST and WS"| N
    S["Spectator Browsers (React)"] -->|"WS Read-Only"| N

    N -->|"HTTP / WS"| API1["FastAPI Instance 1"]
    N -->|"HTTP / WS"| API2["FastAPI Instance 2"]

    API1 -->|"Async SQLAlchemy"| PG[("PostgreSQL (Quizzes, History, Analytics)")]
    API2 -->|"Async SQLAlchemy"| PG

    API1 <-->|"Pub/Sub, Hashes, ZSETs"| RD[("Redis (Room State and Live Leaderboards)")]
    API2 <-->|"Pub/Sub, Hashes, ZSETs"| RD
```

### Architectural Split
- **REST API (HTTP):** Handles durable operations—quiz and question CRUD, room creation, history/analytics queries, and authentication.
- **WebSockets (WS):** Handles low-latency stateful room events—lobby rosters, game state transitions, synchronized question ticks, answer submissions, and live leaderboard broadcasts.

---

## Tech Stack

| Layer | Technology | Purpose |
| :--- | :--- | :--- |
| **Backend API** | FastAPI, Uvicorn, Pydantic v2 | Async REST endpoints, schema validation, and ASGI lifecycle |
| **Real-Time Layer** | FastAPI Native WebSockets, Browser WebSocket API | Typed JSON event protocol over persistent duplex connections |
| **Database & ORM** | PostgreSQL, SQLAlchemy (Async), Alembic | Persistent storage for quizzes, questions, sessions, and analytics |
| **State & Scaling** | Redis (Hashes, Sorted Sets, Pub/Sub) | Ephemeral room state, O(log N) live leaderboards, multi-instance fan-out |
| **Frontend** | React, TypeScript, Vite, Tailwind CSS | Responsive host dashboard, player arena, and live leaderboard UI |
| **Infrastructure** | Docker, Docker Compose, Nginx | Containerized local services, WebSocket proxying, and one-command setup |

---

## Planned Project Structure

```text
QUIZZzer/
├── backend/
│   ├── alembic/                 # Database migrations
│   ├── app/
│   │   ├── api/                 # REST route handlers (quizzes, rooms, analytics)
│   │   ├── core/                # Config, database, Redis, security utilities
│   │   ├── models/              # SQLAlchemy ORM models
│   │   ├── schemas/             # Pydantic REST & WebSocket message schemas
│   │   ├── services/            # Scoring engine, game state machine, RoomStore
│   │   ├── ws/                  # WebSocket endpoint & ConnectionManager
│   │   └── main.py              # FastAPI application entrypoint
│   ├── tests/                   # Pytest unit & WebSocket integration tests
│   ├── Dockerfile
│   └── pyproject.toml
├── frontend/
│   ├── src/
│   │   ├── api/                 # Typed REST client
│   │   ├── components/          # Shared UI, timer, leaderboard, question cards
│   │   ├── hooks/               # WebSocket connection & clock-sync hooks
│   │   ├── pages/               # Home, Host Dashboard, Lobby, Game Arena, Analytics
│   │   └── types/               # TypeScript protocol & domain types
│   ├── Dockerfile
│   └── package.json
├── nginx/
│   └── nginx.conf               # Reverse proxy with WebSocket upgrade headers
├── docker-compose.yml
└── README.md
```

---

## Real-Time Communication & Scoring Highlights

### Typed WebSocket Protocol
All client-server and server-client messages follow a strict JSON envelope validated by Pydantic schemas on the backend and TypeScript discriminated unions on the frontend:

```json
{
  "type": "SUBMIT_ANSWER",
  "payload": {
    "question_index": 0,
    "selected_options": [2]
  }
}
```

### Clock-Offset Timer Synchronization
Rather than ticking a timer independently from `Date.now()` on each browser, the server broadcasts UTC `server_now` and `ends_at` timestamps with every `QUESTION_STARTED` and `ROOM_STATE_SYNC` event. Each client computes `clock_offset = server_now - Date.now()` and calculates remaining time relative to `ends_at`, keeping all participants synchronized even with skewed local system clocks.

### Time-Weighted Scoring
For correct answers submitted within the active window, scores reward both accuracy and speed:

```text
score = round(base_points * (0.5 + 0.5 * (remaining_ms / total_ms)))
```

All timing checks and score calculations run strictly on the server using the server's receive timestamp.

---

## Development Roadmap

### Phase 1 — MVP
- [ ] Project scaffolding, FastAPI + Vite setup, local Postgres & Redis containers
- [ ] Quiz & question CRUD API + Host Dashboard
- [ ] WebSocket `ConnectionManager` & concurrent room lobby
- [ ] Game state machine & synchronized countdown timer
- [ ] Server-side answer validation, deduplication & time-weighted scoring
- [ ] Live leaderboard & end-of-game podium
- [ ] Heartbeats, disconnect handling & token-based reconnection
- [ ] Automated backend & WebSocket integration tests

### Phase 2 — Advanced Features
- [ ] Spectator mode (read-only live room stream)
- [ ] Public room browser & password-protected private rooms
- [ ] Multiple-select, true/false, and image-based questions
- [ ] Live host controls (pause, resume, skip question, kick player)
- [ ] Real-time animations & who-has-answered indicators
- [ ] Quiz history, player stats & analytics dashboard
- [ ] Redis session store, Sorted-Set leaderboards & Pub/Sub scaling
- [ ] Full Docker & Nginx `docker-compose.yml` one-command setup

---

## Getting Started

> **Status:** Active milestone-by-milestone development. Full one-command orchestration via `docker-compose.yml` will be added once Phase 1 and Phase 2 milestones are complete.

### Prerequisites
- **Python:** 3.11+
- **Node.js:** 20+ and npm
- **Docker & Docker Compose:** For local PostgreSQL and Redis instances (and full-stack containerization)

### Clone the Repository
```bash
git clone https://github.com/pranavperingeth/QUIZZzer.git
cd QUIZZzer
```

---

## License

This project is licensed under the MIT License.
