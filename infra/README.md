# BackHaulX Local Docker Compose Stack

> **Verification Status:** `docker compose config` and `docker compose up` are **unverified locally** because the `docker` CLI is not installed on this test machine (only YAML syntax was validated via Python `pyyaml`). Do not treat this stack as runtime-verified until you run the commands below on a machine with Docker installed.

Isolated local development stack running **PostgreSQL 16 + PostGIS 3.4**, **Redis 7**, **FastAPI backend**, and **Next.js frontend**.

## 1. Configure (Optional Port Isolation)

To avoid colliding with any existing local Postgres/Redis/app ports:

```bash
cp infra/.env.example infra/.env
# Edit POSTGRES_PORT, REDIS_PORT, BACKEND_PORT, FRONTEND_PORT, or COMPOSE_PROJECT_NAME if needed
```

## 2. Validate & Start Isolated Stack

```bash
docker compose -f infra/docker-compose.yml config
docker compose -f infra/docker-compose.yml --env-file infra/.env.example up -d --build
```

## 3. Run Migrations & Seed (Only Against This Isolated Compose DB)

```bash
docker compose -f infra/docker-compose.yml exec backend alembic upgrade head
docker compose -f infra/docker-compose.yml exec backend python -m app.seed
```

## 4. Verify & Stop

- Backend health: `http://localhost:8000/health` (or `http://localhost:${BACKEND_PORT}/health`)
- Frontend web: `http://localhost:3000` (or `http://localhost:${FRONTEND_PORT}`)

Stop containers (keeps named volumes intact):

```bash
docker compose -f infra/docker-compose.yml down
```

Stop and remove **only** this compose project's volumes:

```bash
docker compose -f infra/docker-compose.yml down -v
```
