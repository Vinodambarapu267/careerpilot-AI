# Production Scalability Plan

1. **Horizontal API Scaling:** Run 2+ stateless `apps/api` replicas behind a reverse proxy/load balancer with HTTP keep-alive (`keepAliveTimeout = 65s`), sharing PostgreSQL and Redis.
2. **Dedicated Worker Isolation:** Keep `apps/worker` in a separate container/process so BullMQ 6-hour job syncs and document extraction never block API event-loop latency.
3. **Database Connection Pooling:** Use PgBouncer or Prisma `connection_limit` tuned per replica (`replicas * pool_size < max_connections`).
4. **Further Latency Wins (Next Steps):**
   - Add Redis cache-aside to `GET /matches`, `GET /applications`, and `GET /notifications` (currently uncached, `p95` `566–1468 ms` under 25 concurrent workers).
   - Enable Redis-backed `@nestjs/throttler` storage for distributed rate limiting across multiple API replicas.
