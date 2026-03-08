# FastAPI + Celery + Redis

FastAPI, Celery, Redis를 조합한 비동기 백그라운드 작업 처리 튜토리얼입니다.

## 개요

- **FastAPI**: HTTP API 서버. 작업 요청을 받고 상태를 조회합니다.
- **Celery**: 백그라운드 작업 큐 워커. 시간이 오래 걸리는 작업을 비동기로 처리합니다.
- **Redis**: Celery의 메시지 브로커(Broker)이자 결과 백엔드(Backend)로 사용됩니다.
- **Flower**: Celery 작업을 웹 UI로 모니터링합니다.

### 흐름

```
클라이언트
  │
  ▼
FastAPI (POST /tasks)
  │  task_id 반환
  ▼
Redis (메시지 큐에 작업 적재)
  │
  ▼
Celery Worker (작업 실행)
  │  결과를 Redis에 저장
  ▼
FastAPI (GET /tasks/{task_id})
  │  Redis에서 상태 조회
  ▼
클라이언트 (상태 확인)
```

---

## 빠른 시작

```bash
cp .env.example .env
docker compose up --build
```

| 서비스 | URL |
|--------|-----|
| 작업 모니터 UI | http://localhost:8000 |
| Swagger Docs | http://localhost:8000/docs |
| Flower (Celery 모니터링) | http://localhost:5555 |

---

## 프로젝트 구조

```
├── app/
│   ├── celery_app.py   # Celery 인스턴스 (broker/backend: Redis)
│   ├── tasks.py        # Celery 태스크 정의
│   └── main.py         # FastAPI 엔드포인트 + 프론트엔드 서빙
├── frontend/
│   ├── index.html      # 마크업
│   ├── style.css       # 스타일
│   └── app.js          # 태스크 생성 및 상태 폴링 로직
├── docker/
│   └── Dockerfile
├── docker-compose.yml
└── pyproject.toml
```

---

## 핵심 코드 설명

### 1. Celery 설정 (`app/celery_app.py`)

```python
REDIS_URL = os.getenv("REDIS_URL", "redis://localhost:6379/0")

celery = Celery(__name__, broker=REDIS_URL, backend=REDIS_URL, include=["app.tasks"])
```

- `broker`: 작업을 전달하는 메시지 큐 URL
- `backend`: 작업 결과를 저장하는 저장소 URL
- `include`: Worker 시작 시 자동으로 로드할 태스크 모듈 목록

### 2. 태스크 정의 (`app/tasks.py`)

```python
@celery.task
def sleep_task():
    time.sleep(10)
    return "done"
```

`@celery.task` 데코레이터로 일반 함수를 Celery 태스크로 등록합니다. `sleep_task`는 10초 대기 후 완료되며, 오래 걸리는 작업(이메일 발송, 데이터 처리 등)을 시뮬레이션합니다.

### 3. FastAPI 엔드포인트 (`app/main.py`)

```python
@app.post("/tasks")
def create_task():
    task = sleep_task.delay()           # 큐에 등록, 즉시 반환
    return {"task_id": task.id}

@app.get("/tasks/{task_id}")
def get_task(task_id: str):
    result = celery.AsyncResult(task_id)  # Redis에서 상태 조회
    return {"task_id": task_id, "status": result.status}

@app.get("/")
def index():
    return FileResponse("frontend/index.html")  # 모니터 UI 서빙

app.mount("/static", StaticFiles(directory="frontend"), name="static")
```

- `POST /tasks`: 태스크를 큐에 넣고 `task_id`를 즉시 반환합니다. API가 블로킹되지 않습니다.
- `GET /tasks/{task_id}`: `task_id`로 작업 상태를 조회합니다.
- `GET /`: 프론트엔드 UI를 서빙합니다. FastAPI 서버 하나로 API와 UI를 모두 제공합니다.

### 4. 프론트엔드 UI (`frontend/`)

순수 HTML/CSS/JS로 작성된 백그라운드 작업 모니터입니다.

| 기능 | 설명 |
|------|------|
| 작업 생성 버튼 | `POST /tasks` 호출, task_id를 즉시 목록에 추가 |
| 상태 자동 갱신 | PENDING/STARTED 태스크를 2초마다 폴링 |
| 통계 카드 | 전체 / Pending / Started / Success 카운트 표시 |
| 작업 목록 | task_id, 상태 뱃지, 생성 시각, 경과 시간 |
| 완료 정리 | SUCCESS/FAILURE 항목 일괄 제거 |

#### 태스크 상태값

| 상태 | 설명 |
|------|------|
| `PENDING` | 큐에 등록됨, 아직 실행 전 |
| `STARTED` | 워커가 실행 중 |
| `SUCCESS` | 완료 |
| `FAILURE` | 실패 |

---

## API

```bash
# 작업 생성
curl -X POST http://localhost:8000/tasks
# → {"task_id": "3b2a1c4d-..."}

# 상태 조회
curl http://localhost:8000/tasks/3b2a1c4d-...
# → {"task_id": "3b2a1c4d-...", "status": "PENDING"}
# → {"task_id": "3b2a1c4d-...", "status": "SUCCESS"}
```

---

## 로컬 실행 (Docker 없이)

Redis가 실행 중이어야 합니다.

```bash
uv sync

# 터미널 1 — Celery Worker
uv run celery -A app.celery_app.celery worker -l info

# 터미널 2 — FastAPI
uv run uvicorn app.main:app --reload

# 터미널 3 — Flower (선택)
uv run celery -A app.celery_app.celery flower --port=5555
```

---

## Docker 구성

### Dockerfile

```dockerfile
FROM python:3.11-slim

WORKDIR /app

COPY --from=ghcr.io/astral-sh/uv:latest /uv /usr/local/bin/uv

COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev

COPY app/ ./app/
COPY frontend/ ./frontend/
```

- `uv sync --frozen --no-dev`: `uv.lock`에 고정된 버전만 설치합니다.
- `frontend/`를 컨테이너에 복사해 FastAPI가 UI를 서빙할 수 있도록 합니다.

### docker-compose.yml 서비스 구성

| 서비스 | 역할 |
|--------|------|
| `redis` | 메시지 브로커 + 결과 저장소 (Redis 7) |
| `worker` | Celery 백그라운드 워커 |
| `flower` | Celery 모니터링 UI |
| `api` | FastAPI HTTP 서버 |

`worker`, `flower`, `api` 모두 `redis` 서비스가 준비된 후 실행됩니다 (`depends_on`).

---

## 환경 변수

```bash
cp .env.example .env
```

| 변수 | 기본값 | 설명 |
|------|--------|------|
| `REDIS_URL` | `redis://localhost:6379/0` | Redis 연결 URL |

---

## 의존성

| 패키지 | 버전 | 역할 |
|--------|------|------|
| `fastapi` | >=0.135.1 | HTTP API 프레임워크 |
| `uvicorn` | >=0.41.0 | ASGI 서버 |
| `celery` | >=5.6.2 | 분산 작업 큐 |
| `redis` | >=7.3.0 | Redis Python 클라이언트 |
| `flower` | >=2.0.1 | Celery 모니터링 도구 |
| `python-dotenv` | >=1.2.2 | `.env` 파일 로딩 |

Python **3.11** · 패키지 매니저: [uv](https://github.com/astral-sh/uv)

```bash
uv add <package>    # 패키지 추가
uv remove <package> # 패키지 제거
uv sync             # 의존성 설치
```
